import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FileUp, FolderPlus, Loader2, PenLine, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type {
  FileDonePayload,
  FileProgressPayload,
  TopicDto,
  UnitDto,
} from '@pinpoint/shared';
import { fileDoneSchema, fileProgressSchema } from '@pinpoint/shared';
import { api, apiDelete, apiGet, apiPatch, apiPost, apiUpload } from '../lib/api';
import { connectSocket } from '../lib/socket';
import { queryKeys } from '../lib/query';
import { useLiveUpdates } from '../hooks/useLiveUpdates';
import { Button } from '../components/ui/Button';
import { CameraCapture } from '../components/CameraCapture';
import { FadeIn } from '../components/ui/Motion';
import { CardSkeleton, EmptyState, Skeleton } from '../components/ui/States';

type Stage = 'idle' | 'uploading' | 'analyzing' | 'review' | 'saving';

interface Draft {
  topicId: string;
  title: string;
  notes: string;
  points: string[];
  source: 'uploaded' | 'manual';
}

export function Topic() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [unitTitle, setUnitTitle] = useState('');
  const [showUnitForm, setShowUnitForm] = useState(false);
  const [manual, setManual] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualPoints, setManualPoints] = useState('');

  useLiveUpdates();

  const topicsQuery = useQuery({ queryKey: queryKeys.topics, queryFn: () => apiGet<TopicDto[]>('/topics') });
  const unitsQuery = useQuery({ queryKey: queryKeys.units, queryFn: () => apiGet<UnitDto[]>('/units') });

  const createUnit = useMutation({
    mutationFn: () => apiPost<UnitDto>('/units', { title: unitTitle.trim() }),
    onSuccess: () => {
      setUnitTitle('');
      setShowUnitForm(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.units });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    },
    onError: () => toast.error('Could not create that unit'),
  });

  const createManual = useMutation({
    mutationFn: () =>
      apiPost<TopicDto>('/topics', {
        title: manualTitle.trim(),
        notes: '',
        source: 'manual',
        keyPoints: manualPoints
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .map((text) => ({ text })),
      }),
    onSuccess: (topic) => {
      setManual(false);
      setManualTitle('');
      setManualPoints('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.topics });
      navigate(`/topic/${topic.id}`);
    },
    onError: () => toast.error('Could not save that topic'),
  });

  const removeTopic = useMutation({
    mutationFn: (id: string) => apiDelete(`/topics/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.topics });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    },
  });

  return (
    <div className="space-y-4 pt-2">
      <FadeIn>
        <header>
          <p className="eyebrow">Topic</p>
          <h1 className="mt-1 text-[1.7rem]">Add study material</h1>
          <p className="mt-1 max-w-[52ch] text-[13.5px] leading-relaxed text-muted">
            Upload up to two pages per topic. Your file is stored on upload. Review the key points or discard the topic and its file.
          </p>
        </header>
      </FadeIn>

      <UploadMaterial
        units={unitsQuery.data ?? []}
        onSaved={(topicId) => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.topics });
          void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
          navigate(`/topic/${topicId}`);
        }}
      />

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setManual((v) => !v)}>
          <PenLine size={15} strokeWidth={1.8} />
          Type key points myself
        </Button>
        <Button variant="quiet" size="sm" onClick={() => setShowUnitForm((v) => !v)}>
          <FolderPlus size={15} strokeWidth={1.8} />
          New unit
        </Button>
      </div>

      <AnimatePresence>
        {showUnitForm && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
            onSubmit={(event) => {
              event.preventDefault();
              createUnit.mutate();
            }}
          >
            <div className="card flex gap-2 p-3">
              <input
                className="field"
                placeholder="Biology - Unit 3"
                value={unitTitle}
                onChange={(event) => setUnitTitle(event.target.value)}
                required
              />
              <Button type="submit" size="sm" disabled={createUnit.isPending}>
                Add
              </Button>
            </div>
          </motion.form>
        )}

        {manual && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
            onSubmit={(event) => {
              event.preventDefault();
              createManual.mutate();
            }}
          >
            <div className="card space-y-2 p-4">
              <input
                className="field"
                placeholder="Topic title"
                value={manualTitle}
                onChange={(event) => setManualTitle(event.target.value)}
                required
              />
              <textarea
                className="field min-h-[120px]"
                placeholder={'One key point per line\nChlorophyll absorbs light\nWater is split'}
                value={manualPoints}
                onChange={(event) => setManualPoints(event.target.value)}
              />
              <Button type="submit" size="sm" disabled={createManual.isPending}>
                Save topic
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {(unitsQuery.data ?? []).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {unitsQuery.data?.map((unit) => (
            <span key={unit.id} className="pill">
              {unit.title} · {unit.topicCount}
            </span>
          ))}
        </div>
      )}

      {topicsQuery.isLoading && <CardSkeleton />}

      {topicsQuery.data && topicsQuery.data.length === 0 && (
        <EmptyState
          icon={FileUp}
          title="Nothing uploaded yet"
          body="A photo of one notebook page is enough. Pinpoint needs something to check your explanation against."
        />
      )}

      <ul className="space-y-2">
        {topicsQuery.data?.map((topic) => (
          <li key={topic.id} className="card flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <Link to={`/topic/${topic.id}`} className="block truncate text-[14.5px] font-medium hover:text-pine">
                {topic.title}
              </Link>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {topic.keyPoints.length} key points · {topic.files.length} file
                {topic.files.length === 1 ? '' : 's'} · {topic.source}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Delete ${topic.title}`}
              onClick={() => removeTopic.mutate(topic.id)}
              className="rounded-full p-1.5 text-muted hover:text-bad"
            >
              <Trash2 size={15} strokeWidth={1.7} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UploadMaterial({
  units,
  onSaved,
}: {
  units: UnitDto[];
  onSaved: (topicId: string) => void;
}) {
  const [stage, setStage] = useState<Stage>('idle');
  const [progress, setProgress] = useState(0);
  const [stageLabel, setStageLabel] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [unitId, setUnitId] = useState<string>('');
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const client = useQueryClient();
  const [job, setJob] = useState<{topicId: string; fileId: string; pageCount: number; demo: boolean}>();
  const removeDraft = useCallback(async (id: string) => {
    await apiDelete(`/topics/${id}`);
    for (const queryKey of [queryKeys.dashboard, queryKeys.topics, queryKeys.units]) {
      void client.invalidateQueries({queryKey});
    }
  }, [client]);

  // A job may already be complete by the time the upload returns.
  useEffect(() => {
    if (!job || stage !== 'analyzing') return;
    const socket = connectSocket();
    const controller = new AbortController();
    let timer: number;
    const matches = (data: {topicId: string; fileId: string}) =>
      !controller.signal.aborted && data.topicId === job.topicId && data.fileId === job.fileId;
    const onProgress = (raw: unknown) => {
      const parsed = fileProgressSchema.safeParse(raw);
      if (!parsed.success || !matches(parsed.data)) return;
      const payload: FileProgressPayload = parsed.data;
      setProgress(previous => Math.max(previous, payload.progress));
      setStageLabel(payload.stage);
    };
    const onDone = (raw: unknown) => {
      const parsed = fileDoneSchema.safeParse(raw);
      if (!parsed.success || !matches(parsed.data)) return;
      controller.abort();
      const {title, notes, keyPoints} = parsed.data.extraction;
      setDraft(current => current && {...current, title, notes, points: keyPoints.map(kp => kp.text)});
      setStage('review');
    };
    const fail = (message: string) => {
      if (controller.signal.aborted) return;
      controller.abort();
      setStage('idle');
      toast.error(message);
    };
    const deadline = window.setTimeout(() => fail('Processing is delayed. Check your topics or try uploading again.'), 120000);
    const poll = async () => {
      if (controller.signal.aborted) return;
      try {
        const status = await api<Partial<FileDonePayload> & {stage: string; error?: {message: string}}>(
          `/topics/${job.topicId}/files/${job.fileId}/job`, {signal: controller.signal});
        if (status.stage === 'done') onDone({...status, pageCount: job.pageCount});
        else if (status.stage === 'error' && status.fileId === job.fileId && status.topicId === job.topicId)
          fail(status.error?.message || 'Processing failed. Try another file.');
        else onProgress(status);
      } catch {
        // Temporary network errors are retried until the deadline.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 2000);
    };
    socket.on('file:progress', onProgress);
    socket.on('file:done', onDone);
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(deadline);
      socket.off('file:progress', onProgress);
      socket.off('file:done', onDone);
    };
  }, [job, stage]);

  const upload = useCallback(
    async (file: File) => {
      let createdId: string | undefined;
      setStage('uploading');
      setProgress(5);
      setStageLabel('uploading');
      try {
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60);
        const topic = await apiPost<TopicDto>('/topics', {
          title: baseName || 'New topic',
          notes: '',
          source: 'uploaded',
          keyPoints: [],
          unitId: unitId || null,
        });
        setDraft({ topicId: topic.id, title: topic.title, notes: '', points: [], source: 'uploaded' });
        createdId = topic.id;
        const form = new FormData();
        form.append('file', file);
        const result = await apiUpload<{fileId: string; pageCount: number; demo: boolean}>(`/topics/${topic.id}/files`, form);
        setJob({...result, topicId: topic.id});
        setStage('analyzing');
        setStageLabel('reading');
      } catch (err) {
        setStage('idle');
        if (createdId) await removeDraft(createdId).catch(() => toast.error('Could not remove the incomplete topic.'));
        const message = err instanceof Error ? err.message : 'Upload failed';
        toast.error(message);
      }
    },
    [unitId, removeDraft],
  );

  const save = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    setStage('saving');
    try {
      await apiPatch<TopicDto>(`/topics/${draft.topicId}`, {
        title: draft.title.trim() || 'Untitled topic',
        notes: draft.notes,
        keyPoints: draft.points.filter((p) => p.trim()).map((text) => ({ text })),
      });
      toast.success('Saved. Now explain it out loud.');
      setSaving(false);
      setStage('idle');
      setDraft(null);
      setProgress(0);
      onSaved(draft.topicId);
    } catch {
      setSaving(false);
      setStage('review');
      toast.error('Could not save. Check the key points.');
    }
  }, [draft, onSaved]);

  if ((stage === 'review' || stage === 'saving') && draft) {
    return (
      <FadeIn>
        <div className="card space-y-3 p-4">
          <div className="flex items-center gap-2 text-good">
            <Check size={16} strokeWidth={2} />
            <p className="text-[12.5px] font-medium">{job?.demo ? 'Demo mode — these are sample notes. Your file was not analyzed.' : 'Review the notes and key points before saving.'}</p>
          </div>
          <input
            className="field text-[15px] font-medium"
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
          <textarea
            className="field min-h-[86px] text-[13.5px]"
            value={draft.notes}
            placeholder="Short notes"
            onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          />
          <div className="space-y-2">
            <p className="eyebrow">Key points ({draft.points.length})</p>
            {draft.points.map((point, index) => (
              <div key={index} className="flex items-start gap-2">
                <span className="mt-3 w-5 shrink-0 text-right text-[11px] text-muted tabular-nums">{index + 1}</span>
                <textarea
                  className="field min-h-[46px] flex-1 py-2 text-[13.5px]"
                  value={point}
                  onChange={(event) => {
                    const next = [...draft.points];
                    next[index] = event.target.value;
                    setDraft({ ...draft, points: next });
                  }}
                />
                <button
                  type="button"
                  aria-label="Remove key point"
                  onClick={() => setDraft({ ...draft, points: draft.points.filter((_, i) => i !== index) })}
                  className="mt-2.5 text-muted hover:text-bad"
                >
                  <Trash2 size={14} strokeWidth={1.7} />
                </button>
              </div>
            ))}
            <Button
              variant="quiet"
              size="sm"
              onClick={() => setDraft({ ...draft, points: [...draft.points, ''] })}
            >
              <Plus size={14} strokeWidth={1.9} />
              Add a point
            </Button>
          </div>
          <div className="flex gap-2 border-t border-line pt-3">
            <Button onClick={() => void save()} disabled={saving}>
              Save topic
            </Button>
            <Button
              variant="quiet"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await removeDraft(draft.topicId);
                  setDraft(null);
                  setStage('idle');
                } catch {
                  toast.error('Could not discard this topic. Try again.');
                } finally {
                  setSaving(false);
                }
              }}
            >
              Discard
            </Button>
          </div>
        </div>
      </FadeIn>
    );
  }

  if (stage === 'uploading' || stage === 'analyzing') {
    return (
      <div className="card space-y-3 p-4">
        <div className="flex items-center gap-2 text-[13px]">
          <Loader2 size={15} className="animate-spin text-pine" strokeWidth={1.9} />
          <span>{job?.demo && stage === 'analyzing' ? 'Preparing sample notes…' : stageLabel !== 'uploading' ? 'Finding key points…' : 'Uploading…'}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-pill bg-[color-mix(in_srgb,var(--line)_70%,transparent)]">
          <motion.div
            className="h-full rounded-pill bg-pine"
            animate={{ width: `${Math.max(6, progress)}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>
        <Skeleton className="h-3 w-2/3" />
      </div>
    );
  }

  return (
    <div
      className={`card space-y-4 p-5 transition-colors ${dragging ? 'border-pine bg-[color-mix(in_srgb,var(--pine)_6%,transparent)]' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files?.[0];
        if (file) void upload(file);
      }}
    >
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-pine bg-pine-soft px-4 py-6">
        <Upload size={26} strokeWidth={1.6} className="text-pine" />
        <h2 className="text-center text-xl text-pine">Drop a PDF or photo here</h2>
        <Button variant="outline" onClick={() => inputRef.current?.click()}>
          <FileUp size={15} strokeWidth={1.8} />
          Choose a file
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
        {units.length > 0 && (
          <select
            className="field h-9 w-auto max-w-full py-0 text-[13px]"
            value={unitId}
            onChange={(event) => setUnitId(event.target.value)}
            aria-label="Unit"
          >
            <option value="">No unit</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.title}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="border-t border-dashed border-line pt-3">
        <CameraCapture
          showPicker={false}
          label="Photograph a page"
          hint="Fill the frame with the page"
          onCapture={(file) => void upload(file)}
        />
      </div>
    </div>
  );
}
