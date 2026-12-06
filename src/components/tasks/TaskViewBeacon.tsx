import React, { useEffect, useRef } from 'react';
import { recordTaskViewSafe } from '@/lib/taskAnalytics';

interface TaskViewBeaconProps {
  taskId?: string | null;
  disabled?: boolean;
}

export const TaskViewBeacon: React.FC<TaskViewBeaconProps> = ({
  taskId,
  disabled = false,
}) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
  }, [taskId]);

  useEffect(() => {
    if (disabled || !taskId || firedRef.current) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      if (taskId) {
        firedRef.current = true;
        recordTaskViewSafe(taskId);
      }
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !firedRef.current) {
            firedRef.current = true;
            recordTaskViewSafe(taskId);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.35 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [taskId, disabled]);

  return <span ref={ref} aria-hidden="true" className="block h-0 w-0 overflow-hidden" />;
};

export default TaskViewBeacon;
