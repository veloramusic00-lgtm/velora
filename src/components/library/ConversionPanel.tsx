import { useEffect, useRef, useState } from 'react';
import { conversionManager } from '../../music/conversion/ConversionManager';
import type { ConversionJob, ConversionOutputFormat } from '../../music/conversion/Conversion.types';
import { useAppState } from '../../context/AppStateContext';

export function ConversionPanel() {
  const { notify } = useAppState();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const conversionRunRef = useRef(false);
  const [files, setFiles] = useState<File[]>([]);
  const [outputFormat, setOutputFormat] = useState<ConversionOutputFormat>('flac');
  const [jobs, setJobs] = useState<ConversionJob[]>(conversionManager.getJobs());
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  useEffect(() => conversionManager.subscribe(setJobs), []);

  const enqueueFiles = async () => {
    try {
      for (const file of files) await conversionManager.enqueue(file, outputFormat);
      setFiles([]);
      if (inputRef.current) inputRef.current.value = '';
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to save files for conversion.', 'error');
    }
  };

  const startConversions = async () => {
    if (conversionRunRef.current) return;
    conversionRunRef.current = true;
    setActiveJobId('queue');
    try {
      await conversionManager.ready();
      const queued = conversionManager
        .getJobs()
        .filter((job) => job.state === 'queued')
        .sort((left, right) => left.createdAtIso.localeCompare(right.createdAtIso));
      for (const job of queued) {
        setActiveJobId(job.id);
        const output = await conversionManager.convert(job.id);
        if (output) {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(output.blob);
          link.download = output.fileName;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        }
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to complete audio conversion.', 'error');
    } finally {
      setActiveJobId(null);
      conversionRunRef.current = false;
    }
  };

  const downloadOutput = async (jobId: string) => {
    try {
      const output = await conversionManager.getOutput(jobId);
      if (!output) throw new Error('The saved conversion output is unavailable.');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(output.blob);
      link.download = output.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to retrieve the converted file.', 'error');
    }
  };

  const retryJob = async (jobId: string) => {
    try {
      await conversionManager.retry(jobId);
      await startConversions();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to retry audio conversion.', 'error');
    }
  };

  return (
    <section aria-label="Convert audio files" className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <h2 style={{ fontSize: 18, fontWeight: 600 }}>Convert audio files</h2>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          Originals stay on this device. Lossy sources converted to FLAC or WAV remain marked Converted Lossy.
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".flac,.wav,.mp3,.aac,.m4a,.ogg,.opus"
        multiple
        onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ fontSize: 13 }}>
          Output format
          <select
            className="v-input"
            value={outputFormat}
            onChange={(event) => setOutputFormat(event.target.value as ConversionOutputFormat)}
            style={{ marginLeft: 8 }}
          >
            <option value="flac">FLAC</option>
            <option value="wav">WAV</option>
            <option value="mp3">MP3 320 kbps</option>
            <option value="aac">AAC 256 kbps</option>
            <option value="m4a">M4A / AAC</option>
            <option value="opus">Opus</option>
          </select>
        </label>
        <button type="button" className="v-btn v-btn--secondary" onClick={() => void enqueueFiles()} disabled={files.length === 0}>
          Add files
        </button>
        <button
          type="button"
          className="v-btn v-btn--primary"
          onClick={() => void startConversions()}
          disabled={activeJobId !== null || !jobs.some((job) => job.state === 'queued')}
        >
          Convert queued files
        </button>
        <button
          type="button"
          className="v-btn v-btn--secondary"
          onClick={() => void conversionManager.clearHistory().catch((error: unknown) =>
            notify(error instanceof Error ? error.message : 'Unable to clear conversion history.', 'error')
          )}
          disabled={!jobs.some((job) => !['queued', 'running'].includes(job.state))}
        >
          Clear completed history
        </button>
      </div>
      {jobs.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>No conversion history.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {jobs.map((job) => (
            <article key={job.id} className="v-card" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 13 }}>{job.fileName}</strong>
                <span className="v-badge">
                  {job.outputFormat.toUpperCase()} · {job.state} · {job.progressPct}%
                </span>
              </div>
              {job.convertedLossy && (
                <p style={{ fontSize: 12, color: 'var(--v-warning)', marginTop: 6 }}>
                  Converted Lossy: conversion cannot restore information discarded by the source codec.
                </p>
              )}
              {job.error && (
                <p role="alert" style={{ fontSize: 12, color: 'var(--v-danger)', marginTop: 6 }}>
                  {job.error}
                </p>
              )}
              {job.state === 'running' && (
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ marginTop: 8 }}
                  onClick={() => void conversionManager.cancel(job.id).catch((error: unknown) =>
                    notify(error instanceof Error ? error.message : 'Unable to cancel conversion.', 'error')
                  )}
                >
                  Cancel
                </button>
              )}
              {job.state === 'completed' && (
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ marginTop: 8 }}
                  onClick={() => void downloadOutput(job.id)}
                >
                  Download converted file
                </button>
              )}
              {(job.state === 'failed' || job.state === 'interrupted') && (
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ marginTop: 8 }}
                  onClick={() => void retryJob(job.id)}
                >
                  Retry conversion
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
