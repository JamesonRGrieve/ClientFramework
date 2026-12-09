// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { csrfHeaders } from '@zephyrex/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { HTTP_STATUS, isSuccessStatus } from '../api/httpStatus';
import { ApiError } from './client';
import { useZephyrexConfig } from './ZephyrexProvider';
import { sessionIdentity } from './sessionCache';
import { answerUnauthorized } from './sessionEnd';

const PERCENT = 100;

export interface UploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

/** Where and how a file goes up, and what the server must answer. Keep it stable (a module constant or `useMemo`). */
export interface UploadRequest<T> {
  /** The server path, after the configured base URL, query string included. */
  path: (file: File) => string;
  /** What is sent: the file in a form, or the file's own bytes. */
  body: (file: File) => XMLHttpRequestBodyInit;
  /** Headers besides the CSRF token, such as the file's `Content-Type` when its bytes go as they are. */
  headers?: (file: File) => Readonly<Record<string, string>>;
  /** What a successful answer must be. */
  answer: z.ZodType<T>;
}

export interface Upload<T> {
  /** Uploads a file; resolves to the server's answer, or null when it failed (see `error`) or was cancelled. */
  upload: (file: File) => Promise<T | null>;
  /** Stops every upload still going: each resolves to null, and none is reported as an error. */
  cancel: () => void;
  /** Whether any upload is still going. */
  uploading: boolean;
  /** The latest upload's progress. */
  progress: UploadProgress | null;
  /**
   * Why the latest upload failed: the server's refusal as an ApiError (its reason, status and code),
   * a StepUpRequiredError when it asks for a recent sign-in, or a network or answer failure.
   */
  error: Error | null;
}

/** An upload stopped by `cancel()` or by the component unmounting: not a failure to report. */
class UploadCancelled extends Error {}

/** Sends one request with upload progress: the session cookie rides along, the write carries the CSRF token. */
async function send<T>(
  xhr: XMLHttpRequest,
  url: string,
  file: File,
  request: UploadRequest<T>,
  onProgress: (progress: UploadProgress) => void,
): Promise<T> {
  const sentAs = sessionIdentity();
  const status = await new Promise<number>((resolve, reject) => {
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        onProgress({ loaded: e.loaded, total: e.total, percent: Math.round((e.loaded / e.total) * PERCENT) });
      }
    });
    xhr.addEventListener('load', () => {
      resolve(xhr.status);
    });
    xhr.addEventListener('error', () => {
      reject(new Error('Upload failed: network error'));
    });
    xhr.addEventListener('abort', () => {
      reject(new UploadCancelled('Upload cancelled'));
    });
    xhr.open('POST', url);
    const headers = { ...request.headers?.(file), ...csrfHeaders('POST') };
    for (const [header, value] of Object.entries(headers)) {
      xhr.setRequestHeader(header, value);
    }
    xhr.send(request.body(file));
  });
  const body = xhr.responseText;
  if (status === HTTP_STATUS.UNAUTHORIZED) {
    // A step-up keeps the session; any other 401 ended it, and the page is told, as ZephyrexClient does.
    throw answerUnauthorized(body, sentAs) ?? new ApiError(status, body);
  }
  if (!isSuccessStatus(status)) {
    // The server's reason, read as ZephyrexClient reads a refusal.
    throw new ApiError(status, body);
  }
  try {
    const answered = request.answer.safeParse(JSON.parse(body));
    if (answered.success) {
      return answered.data;
    }
  } catch {
    // Not JSON: not an upload result either.
  }
  throw new Error('Upload failed: the server’s answer was not an upload result');
}

/**
 * Uploads files as `request` says, with progress and the last error. `uploading` holds while any
 * upload is going; `progress` and `error` are the latest upload's, so an earlier one ending doesn't
 * touch them. Unmounting stops every upload still going, as `cancel()` does.
 */
export function useUpload<T>(request: UploadRequest<T>): Upload<T> {
  const { config } = useZephyrexConfig();
  const [going, setGoing] = useState(0);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<Error | null>(null);
  /** The requests still going, to stop on cancel or unmount. */
  const inFlight = useRef(new Set<XMLHttpRequest>());
  /** The latest upload's request: only it writes progress and error. */
  const latest = useRef<XMLHttpRequest | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const requests = inFlight.current;
    return (): void => {
      mounted.current = false;
      for (const xhr of requests) {
        xhr.abort();
      }
    };
  }, []);

  const upload = useCallback(
    async (file: File): Promise<T | null> => {
      const xhr = new XMLHttpRequest();
      inFlight.current.add(xhr);
      latest.current = xhr;
      const isLatest = (): boolean => mounted.current && latest.current === xhr;
      setGoing((n) => n + 1);
      setError(null);
      setProgress({ loaded: 0, total: file.size, percent: 0 });
      try {
        return await send(xhr, `${config.server.baseUrl}${request.path(file)}`, file, request, (now) => {
          if (isLatest()) {
            setProgress(now);
          }
        });
      } catch (err) {
        if (isLatest()) {
          if (err instanceof UploadCancelled) {
            setProgress(null);
          } else {
            setError(err instanceof Error ? err : new Error(String(err)));
          }
        }
        return null;
      } finally {
        inFlight.current.delete(xhr);
        if (mounted.current) {
          setGoing((n) => n - 1);
        }
      }
    },
    [config.server.baseUrl, request],
  );

  const cancel = useCallback((): void => {
    for (const xhr of inFlight.current) {
      xhr.abort();
    }
  }, []);

  return { upload, cancel, uploading: going > 0, progress, error };
}
