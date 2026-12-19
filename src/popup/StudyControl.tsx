import { useEffect, useState } from 'react';
import { getStudy, onStudyChanged, setAdaptation, updateStudy } from '../shared/storage';
import { sendToTab } from '../shared/messages';
import { TIMEOUTS, withTimeout } from '../shared/async';
import type { StudyMemory } from '../shared/types';

// Study sessions in the popup (feature E): "Start studying" opens the session's
// to-do list on the page (bottom-right); a running session can be ended here.

export function StudyControl({ tabId }: { tabId: number }) {
  const [study, setStudy] = useState<StudyMemory | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    void getStudy().then(setStudy);
    return onStudyChanged(setStudy);
  }, []);

  if (study === null) return null;
  const open = study.tasks.filter((task) => !task.done);
  const running = study.tasks.find((task) => task.id === study.active?.taskId) ?? null;

  const openList = async () => {
    setProblem('');
    try {
      const reply = await withTimeout(sendToTab(tabId, { type: 'OPEN_STUDY' }), TIMEOUTS.tabReplyMs, 'the page');
      if (reply.ok) window.close();
      else setProblem(reply.reason ?? 'Could not open the study session on this page.');
    } catch {
      setProblem('Could not open the study session on this page. Reload the tab and try again.');
    }
  };

  const end = async () => {
    await updateStudy((current) => ({ ...current, active: null }));
    if (running) await setAdaptation('focus-mode', null);
  };

  const summary =
    running !== null
      ? `Timer running: ${running.text}.`
      : open.length === 0
        ? 'A to-do list with a timer for each task, focus mode and a gentle nudge if you drift.'
        : `${open.length} ${open.length === 1 ? 'task' : 'tasks'} still to do.`;

  return (
    <section className="annotate study" aria-labelledby="study-heading" data-testid="study-popup">
      <h2 id="study-heading">Study session</h2>
      <p className="muted hint" data-testid="study-popup-status">
        {summary}
      </p>
      {problem && (
        <p role="alert" className="hint notice" data-testid="study-problem">
          {problem}
        </p>
      )}
      <div className="study-actions">
        <button type="button" data-testid="study-open-popup" onClick={() => void openList()}>
          {study.active ? 'Open my task list' : 'Start studying'}
        </button>
        {study.active && (
          <button type="button" className="secondary" data-testid="study-end-popup" onClick={() => void end()}>
            End session
          </button>
        )}
      </div>
    </section>
  );
}
