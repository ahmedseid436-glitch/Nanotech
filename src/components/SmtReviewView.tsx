import { useState } from 'react';
import { CheckSquare, Download, Plus, Radio, Square } from 'lucide-react';
import type {
  KpiRecord,
  RoutineTaskRecord,
  SmtReviewRecord,
  WorkspaceActivityEntry,
} from '../types/dashboard';
import { computeDepartmentComposites } from '../utils/analytics';
import { StatusText } from './StatusText';

interface SmtReviewViewProps {
  kpis: KpiRecord[];
  tasks: RoutineTaskRecord[];
  reviews: SmtReviewRecord[];
  onToggleTask: (taskId: string) => void;
  onAddDecision: (reviewId: string, decisionText: string) => void;
  onRecordNewReview: (review: Omit<SmtReviewRecord, 'id'>) => void;
  onDownloadPpt: () => void;
  readOnly?: boolean;
  recentActivity?: WorkspaceActivityEntry[];
  sseConnected?: boolean;
  isAdmin?: boolean;
}

export function SmtReviewView({
  kpis,
  tasks,
  reviews,
  onToggleTask,
  onAddDecision,
  onRecordNewReview,
  onDownloadPpt,
  readOnly = false,
  recentActivity = [],
  sseConnected = false,
  isAdmin = false,
}: SmtReviewViewProps) {
  const composite = computeDepartmentComposites(kpis, tasks);
  const dailyTasks = tasks.filter((t) => t.cadence === 'Daily');
  const completedDaily = dailyTasks.filter((t) => t.completed).length;

  const [newDecision, setNewDecision] = useState('');
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const [chairName, setChairName] = useState('Head of Operations');
  const [signOffStatus, setSignOffStatus] =
    useState<SmtReviewRecord['status']>('Approved');
  const [signOffNote, setSignOffNote] = useState('');
  const [signOffError, setSignOffError] = useState<string | null>(null);

  const handleDecisionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDecision.trim();
    if (trimmed.length < 6) {
      setDecisionError('Please enter a concrete SMT action item (at least 6 characters).');
      return;
    }
    setDecisionError(null);
    if (reviews.length > 0) {
      onAddDecision(reviews[0].id, trimmed);
    } else {
      onRecordNewReview({
        period: 'YTD 2026 · SMT Validation Review',
        chair: chairName.trim() || 'Head of Operations',
        status: signOffStatus,
        summary: 'SMT action item logged during YTD 2026 validation & 48-hour rollout.',
        decisions: [trimmed],
        recordedBy: 'SMT Live Session',
        recordedDate: new Date().toISOString().slice(0, 10),
      });
    }
    setNewDecision('');
  };

  const handleSignOffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = signOffNote.trim();
    if (trimmed.length < 10) {
      setSignOffError('Please provide an executive sign-off summary (at least 10 characters).');
      return;
    }
    setSignOffError(null);
    onRecordNewReview({
      period: 'YTD 2026 · SMT Sign-Off Addendum',
      chair: chairName.trim() || 'Head of Operations',
      status: signOffStatus,
      summary: trimmed,
      decisions: ['Logged during Senior Management Team review session.'],
      recordedBy: 'SMT Live Session',
      recordedDate: new Date().toISOString().slice(0, 10),
    });
    setSignOffNote('');
  };

  return (
    <div className="space-y-6">
      {/* Composite Performance Achievements Header */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              YTD 2026 Performance Achievements &amp; SMT Executive Sign-Off
            </h1>
            {isAdmin && (
              <p className="text-xs text-slate-500 mt-0.5">
                Composite Evaluation = 60% Corporate KPI Achievement (K1–K10) + 40% Verified Routine Task Completion
                {readOnly ? ' · Read-Only SMT Review Mode' : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onDownloadPpt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download SMT PPT
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Operations Composite Score</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-slate-900 mt-1">
              {composite.overallCompositePct.toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 mt-1">
              10 Corporate KPIs · {composite.tasksApprovedTotal}/{composite.tasksTotal} Monthly Tasks
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Monthly Routine Task Rate</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#15803D] mt-1">
              {composite.overallTaskRatePct.toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {composite.tasksApprovedTotal} verified out of {composite.tasksTotal} · Daily: {completedDaily}/{dailyTasks.length}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Top Performing Function</p>
            <p className="font-display text-2xl font-bold text-[#0E4D6B] mt-1">
              {composite.topFunction.shortName}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {composite.topFunction.compositeScorePct.toFixed(1)}% weighted achievement
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Top Staff / Function Owner</p>
            <p className="font-display text-2xl font-bold text-[#C81E24] mt-1">
              {composite.topFunction.owner}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {composite.topFunction.compositeScorePct > 0
                ? `${composite.topFunction.compositeScorePct.toFixed(1)}% composite index`
                : 'Awaiting verified YTD 2026 data'}
            </p>
          </div>
        </div>

        {/* Departmental Composite Leaderboard Table */}
        <div className="p-5 border-t border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left font-semibold px-3 py-2.5">Function</th>
                <th className="text-left font-semibold px-3 py-2.5">Owner</th>
                <th className="text-left font-semibold px-3 py-2.5">KPIs Verified</th>
                <th className="text-right font-semibold px-3 py-2.5">KPI Avg %</th>
                <th className="text-left font-semibold px-3 py-2.5">On Track / Watch / At Risk</th>
                <th className="text-right font-semibold px-3 py-2.5">Tasks Verified</th>
                <th className="text-right font-semibold px-3 py-2.5">Task Rate</th>
                <th className="text-left font-semibold px-3 py-2.5 w-40">Composite Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {composite.rows.map((row) => (
                <tr key={row.department} className="hover:bg-slate-50">
                  <td className="px-3 py-3 font-bold text-slate-900">{row.shortName}</td>
                  <td className="px-3 py-3 text-slate-700">{row.owner}</td>
                  <td className="px-3 py-3 font-mono tabular-nums text-slate-600">
                    {row.kpiVerifiedCount}/{row.kpiTotalCount} verified
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {row.kpiAvgPct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-slate-600 font-mono tabular-nums">
                    {row.onTrackCount} On Track · {row.watchCount} Watch · {row.atRiskCount} At Risk
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                    {row.tasksApproved} / {row.tasksTotal}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                    {row.taskRatePct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 bg-slate-100 rounded-xs overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.min(100, row.compositeScorePct)}%`,
                            backgroundColor:
                              row.compositeScorePct >= 90
                                ? '#0E4D6B'
                                : row.compositeScorePct >= 80
                                ? '#D97706'
                                : '#DC2626',
                          }}
                        />
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 w-12 text-right">
                        {row.compositeScorePct.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Team Sync Feed */}
      {recentActivity.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h2 className="font-display text-xs font-bold uppercase tracking-wide text-slate-700">
              Live Team Sync Stream (Procurement · Inventory · KPI Lead)
            </h2>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-600">
              <Radio
                className={`w-3.5 h-3.5 ${
                  sseConnected ? 'text-[#16A34A]' : 'text-slate-400'
                }`}
              />
              {sseConnected ? 'Real-Time Sync Connected' : 'Local Cache'}
            </span>
          </div>
          <ul className="divide-y divide-slate-100 mt-1">
            {recentActivity.slice(0, 5).map((entry) => (
              <li
                key={entry.id}
                className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="text-slate-700">
                  <strong className="text-slate-900">{entry.displayName}</strong> — {entry.action}
                </span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Split: Recorded SMT Reviews & Sign-Off Form vs Daily Routine Task Runs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-5">
          {/* Add Action Item to Active SMT Review */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Recorded Monthly SMT Corporate Reviews
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {readOnly
                    ? 'Read-only executive archive of SMT decisions and follow-up actions'
                    : 'Executive decisions & follow-up actions persist locally for boardroom continuity'}
                </p>
              </div>
            </div>

            {!readOnly && (
              <form onSubmit={handleDecisionSubmit} className="space-y-2">
                <label
                  htmlFor="smt-new-decision"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Add Action Item to Current SMT Review
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="smt-new-decision"
                    type="text"
                    value={newDecision}
                    onChange={(e) => {
                      setNewDecision(e.target.value);
                      if (decisionError) setDecisionError(null);
                    }}
                    placeholder="e.g., Complete YTD 2026 KPI verification & source attachment within 48 hours"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Decision
                  </button>
                </div>
                {decisionError && (
                  <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                    {decisionError}
                  </p>
                )}
              </form>
            )}

            <div className="space-y-4 pt-2">
              {reviews.length === 0 ? (
                <div className="border border-slate-200 rounded-md p-6 text-center text-xs text-slate-500">
                  No SMT review minutes recorded yet. Log an executive sign-off or decision above once YTD 2026 data is verified.
                </div>
              ) : (
                reviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="border border-slate-200 rounded-md p-4 bg-slate-50/50 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        {rev.period} · Chair: {rev.chair}
                      </h3>
                      <StatusText status={rev.status} />
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{rev.summary}</p>
                    <div className="pt-1">
                      <p className="text-[11px] font-semibold text-slate-800 mb-1">
                        Decisions &amp; Follow-up Actions:
                      </p>
                      <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600">
                        {rev.decisions.map((dec, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {dec}
                          </li>
                        ))}
                      </ol>
                    </div>
                    <p className="text-[11px] font-mono text-slate-400 pt-1">
                      Recorded by {rev.recordedBy} · {rev.recordedDate}
                    </p>
                  </article>
                ))
              )}
            </div>
          </section>

          {/* Record Formal SMT Sign-Off Entry */}
          {!readOnly && (
            <section className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="font-display text-base font-bold text-slate-900">
                Record SMT Executive Sign-Off Note
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Log formal boardroom sign-off status from the Head of Operations or Country Director
              </p>
              <form onSubmit={handleSignOffSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="smt-chair" className="block text-xs font-semibold text-slate-700 mb-1">
                      Chair / Reviewer
                    </label>
                    <input
                      id="smt-chair"
                      type="text"
                      value={chairName}
                      onChange={(e) => setChairName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="smt-status" className="block text-xs font-semibold text-slate-700 mb-1">
                      Sign-Off Determination
                    </label>
                    <select
                      id="smt-status"
                      value={signOffStatus}
                      onChange={(e) =>
                        setSignOffStatus(e.target.value as SmtReviewRecord['status'])
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                    >
                      <option value="Approved">Approved</option>
                      <option value="Action Required">Action Required</option>
                      <option value="In Review">In Review</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="smt-note" className="block text-xs font-semibold text-slate-700 mb-1">
                    Executive Sign-Off Minutes
                  </label>
                  <textarea
                    id="smt-note"
                    rows={3}
                    value={signOffNote}
                    onChange={(e) => {
                      setSignOffNote(e.target.value);
                      if (signOffError) setSignOffError(null);
                    }}
                    placeholder="Summarize SMT approval, budget release conditions, and escalation deadlines..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
                  />
                </div>
                {signOffError && (
                  <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                    {signOffError}
                  </p>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer"
                >
                  Save SMT Sign-Off Entry
                </button>
              </form>
            </section>
          )}
        </div>

        {/* Right 5 Cols: Daily Routine Task Runs (4/13) */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Daily Routine Operational Tasks
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {readOnly
                  ? 'Daily routine completion status (read-only view)'
                  : 'Check off completed routine runs to update operations readiness'}
              </p>
            </div>
            <span className="font-mono tabular-nums text-sm font-bold text-[#0E4D6B]">
              {completedDaily} / {dailyTasks.length}
            </span>
          </div>

          <ul className="divide-y divide-slate-100 mt-2">
            {dailyTasks.map((task) => (
              <li key={task.id} className="py-2.5">
                {readOnly ? (
                  <div className="w-full text-left flex items-start gap-2.5">
                    {task.completed ? (
                      <CheckSquare className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-medium ${
                          task.completed ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {task.owner} · {task.connectedKpis.join(', ')}
                      </p>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    className="w-full text-left flex items-start gap-2.5 group cursor-pointer"
                  >
                    {task.completed ? (
                      <CheckSquare className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-300 group-hover:text-slate-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-medium ${
                          task.completed ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {task.owner} · {task.connectedKpis.join(', ')}
                      </p>
                    </div>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
