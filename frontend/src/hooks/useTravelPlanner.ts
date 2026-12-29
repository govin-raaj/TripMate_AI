import { useState, useCallback } from 'react';
import { travelService } from '../api/travelService.ts';
import type {
  TravelResponse,
  TravelStreamEvent,
} from '../api/travelService.ts';
import {
  parseStructuredPlan,
  validatePlanCompleteness,
} from '../types/travel.ts';
import type {
  StructuredPlan,
  ResponseMetadata,
} from '../types/travel.ts';

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  type: 'text' | 'approval';
  threadId?: string;
  plan?: StructuredPlan | null;
  approvalRequest?: string;
  approvalStatus?: 'pending' | 'approved';
  metadata?: ResponseMetadata;
}


export function useTravelPlanner() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentThreadId, setCurrentThreadId] = useState<string | null>(null);
  const [streamEvents, setStreamEvents] = useState<TravelStreamEvent[]>([]);

  const startNewTrip = useCallback(() => {
  setMessages([]);
  setCurrentThreadId(null);
  setError(null);
  setStreamEvents([]);
}, []);

  const extractMetadata = useCallback((response: TravelResponse): ResponseMetadata => {
    const missingFields = response.missing_fields || [];
    const planIsComplete = response.plan_is_complete !== false;

    return {
      planIsComplete,
      missingFields,
      llmCalls: response.llm_calls || 0,
      selectedAgents: response.selected_agents || [],
      supervisorReasoning: response.supervisor_reasoning || '',
      hasWarnings: missingFields.length > 0,
    };
  }, []);

  const processResponse = useCallback((response: TravelResponse) => {
    const parsedPlan = parseStructuredPlan(
      response.structured_plan ??
      response.plan ??
      response.answer ??
      response.itinerary
    );

    const completeness = validatePlanCompleteness(parsedPlan);
    const metadata = extractMetadata(response);

    let content =
      response.answer ||
      response.message ||
      'I have processed your request.';



    if (
      parsedPlan &&
      (content.trim().startsWith('{') || content.includes('```json'))
    ) {
      content =
        parsedPlan.overview ||
        parsedPlan.headline ||
        'Here is your custom travel plan.';
    }

    return { parsedPlan, content, metadata, completeness };
  }, [extractMetadata]);

  const sendMessage = useCallback(
    async (text: string) => {
      setIsLoading(true);
      setError(null);
      setStreamEvents([]);

      const userMsg: Message = {
        id: Date.now().toString(),
        role: 'user',
        content: text,
        type: 'text',
      };

      setMessages((prev) => [...prev, userMsg]);

      try {
        const response: TravelResponse =
          await travelService.streamTravelRequest(
            {
              message: text,
              thread_id: currentThreadId,
            },
            (event) => {
              setStreamEvents((prev) => [...prev, event]);
            }
          );

        if (!response.success) {
          throw new Error(response.error || 'Something went wrong');
        }

        const { parsedPlan, content, metadata, completeness } =
          processResponse(response);

        if (!completeness.isComplete) {
          console.warn(
            'Incomplete trip plan:',
            completeness.missingFields
          );
        }
        const requiresApproval = Boolean(
          response.requires_approval ||
          response.status === 'awaiting_approval'
        );

        const assistantMsg: Message = {
          id: `${Date.now()}-assistant`,
          role: 'assistant',
          content,
          type: requiresApproval ? 'approval' : 'text',
          approvalStatus: requiresApproval ? 'pending' : undefined,
          threadId: response.thread_id || currentThreadId || undefined,
          plan: parsedPlan,
          approvalRequest: response.approval_request,
          metadata,
        };

        if (assistantMsg.threadId) {
          setCurrentThreadId(assistantMsg.threadId);
        }

        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err: unknown) {
        const errorMessage =
          err instanceof Error
            ? err.message
            : 'Failed to process your request. Please try again.';

        setError(errorMessage);
        console.error('Error in sendMessage:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [currentThreadId, processResponse]
  );

  const approvePlan = useCallback(
    async (approved: boolean, feedback: string) => {
      if (!currentThreadId) {
        setError('No active thread found for approval.');
        return;
      }

      // Capture the existing draft tile so the response updates that tile
      // instead of appending a second assistant message.
      const pendingMessage = [...messages]
        .reverse()
        .find(
          (message) =>
            message.role === 'assistant' &&
            message.type === 'approval' &&
            message.threadId === currentThreadId
        );

      setIsLoading(true);
      setError(null);
      // Approval currently uses the existing REST resume endpoint, not SSE.
      // Clear the previous graph events so the loading card won't show a stale agent.
      setStreamEvents([]);

      try {
        const response: TravelResponse =
          await travelService.approveTravelPlan({
            thread_id: currentThreadId,
            approved,
            feedback,
          });

        if (!response.success) {
          throw new Error(response.error || 'Approval failed');
        }

        const { parsedPlan, content, metadata, completeness } =
          processResponse(response);

        if (!completeness.isComplete) {
          console.warn(
            'Incomplete trip plan after approval:',
            completeness.missingFields
          );
        }

        const requiresApproval = Boolean(
          response.requires_approval ||
          response.status === 'awaiting_approval'
        );

        const assistantMsg: Message = {
          id: pendingMessage?.id || `${Date.now()}-assistant`,
          role: 'assistant',
          content,
          type: requiresApproval ? 'approval' : 'text',
          approvalStatus: requiresApproval
            ? 'pending'
            : approved
              ? 'approved'
              : undefined,
          threadId: response.thread_id || currentThreadId,
          plan: parsedPlan,
          approvalRequest: response.approval_request,
          metadata,
        };

        if (assistantMsg.threadId) {
          setCurrentThreadId(assistantMsg.threadId);
        }
        setMessages((prev) => {
          let targetIndex = pendingMessage
            ? prev.findIndex((message) => message.id === pendingMessage.id)
            : -1;

          // Fallback to the latest pending approval for this thread if the
          // captured message was removed or changed while the request ran.
          if (targetIndex < 0) {
            for (let index = prev.length - 1; index >= 0; index -= 1) {
              const message = prev[index];
              if (
                message.role === 'assistant' &&
                message.type === 'approval' &&
                message.threadId === currentThreadId
              ) {
                targetIndex = index;
                break;
              }
            }
          }

          if (targetIndex < 0) {
            return [...prev, assistantMsg];
          }
          return prev.map((message, index) =>
            index === targetIndex
              ? { ...assistantMsg, id: message.id }
              : message
          );
        });
      } catch (err: unknown) {
        const errorMessage =
          err instanceof Error
            ? err.message
            : 'Failed to process your approval. Please try again.';

        setError(errorMessage);
        console.error('Error in approvePlan:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [currentThreadId, messages, processResponse]
  );

  return {
    messages,
    isLoading,
    error,
    sendMessage,
    approvePlan,
    currentThreadId,
    streamEvents,
    setCurrentThreadId,
    startNewTrip,
  };
}
