import { CaricatureError, type AIDriver, type AIDriverContext, type AIDriverOutput } from './types';

export interface RemoteDriverOptions {
  /** Endpoint that accepts the image and returns a stylized one. */
  url: string;
  name?: string;
  method?: string;
  headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);
  /** Multipart field name holding the binary. Default `image`. */
  fieldName?: string;
  /** Send JSON `{ image: <base64>, mode, config }` instead of multipart. */
  json?: boolean;
  /** Extra multipart fields / JSON keys sent alongside the image. */
  extra?: Record<string, string> | ((context: AIDriverContext) => Record<string, string>);
  /**
   * Turns the HTTP response into pixels. Defaults to: JSON `{ image | output | url }`
   * containing a data URL / URL, otherwise the raw response body as a Blob.
   */
  parseResponse?: (response: Response, context: AIDriverContext) => Promise<AIDriverOutput>;
}

async function defaultParse(response: Response): Promise<AIDriverOutput> {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = (await response.json()) as Record<string, unknown>;
    const candidate = body.image ?? body.output ?? body.url ?? body.result ?? body.data;
    const value = Array.isArray(candidate) ? candidate[0] : candidate;
    if (typeof value === 'string') return value;
    throw new CaricatureError('DRIVER_FAILED', 'AI driver response contained no recognizable image field.');
  }
  return response.blob();
}

/**
 * Builds an `AIDriver` that posts the source image to any HTTP endpoint —
 * a Replicate/HuggingFace proxy, or your own backend.
 *
 * ```ts
 * const driver = createRemoteAIDriver({ url: '/api/toonify', headers: { Authorization: `Bearer ${token}` } });
 * const engine = new CaricatureEngine({ driver });
 * ```
 */
export function createRemoteAIDriver(options: RemoteDriverOptions): AIDriver {
  const {
    url,
    name = 'remote',
    method = 'POST',
    fieldName = 'image',
    json = false,
    parseResponse = defaultParse,
  } = options;

  return {
    name,
    async process(input: Blob, context: AIDriverContext): Promise<AIDriverOutput> {
      const headers =
        typeof options.headers === 'function' ? await options.headers() : { ...(options.headers ?? {}) };
      const extra = typeof options.extra === 'function' ? options.extra(context) : { ...(options.extra ?? {}) };

      context.onProgress(0.2);

      let body: BodyInit;
      if (json) {
        const base64 = await blobToBase64(input);
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify({ [fieldName]: base64, mode: context.mode, config: context.config, ...extra });
      } else {
        const form = new FormData();
        form.append(fieldName, input, context.source.fileName ?? 'source.png');
        form.append('mode', context.mode);
        form.append('config', JSON.stringify(context.config));
        for (const [key, value] of Object.entries(extra)) form.append(key, value);
        body = form;
      }

      let response: Response;
      try {
        response = await fetch(url, { method, headers, body, signal: context.signal });
      } catch (error) {
        throw new CaricatureError('DRIVER_FAILED', `AI driver "${name}" could not reach ${url}.`, error);
      }
      context.onProgress(0.8);

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new CaricatureError(
          'DRIVER_FAILED',
          `AI driver "${name}" failed with HTTP ${response.status}. ${detail.slice(0, 200)}`.trim(),
        );
      }
      const output = await parseResponse(response, context);
      context.onProgress(1);
      return output;
    },
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new CaricatureError('DRIVER_FAILED', 'Could not encode the source image.'));
    reader.readAsDataURL(blob);
  });
}

/** Wraps any async function as a driver — handy for tests and custom SDKs. */
export function createCustomDriver(
  name: string,
  handler: (input: Blob, context: AIDriverContext) => Promise<AIDriverOutput>,
): AIDriver {
  return { name, process: handler };
}

export interface ReplicateDriverOptions {
  /** Model version id to run (the long hash from the model's API tab). */
  version: string;
  /**
   * Where to POST. Browsers cannot call `api.replicate.com` directly (no CORS),
   * so point this at your own proxy route in production and keep the token there.
   * Defaults to Replicate's API, which works from Node / server code.
   */
  url?: string;
  /** Replicate API token. Never ship this in client-side code. */
  apiToken?: string;
  name?: string;
  /** Extra model inputs merged next to `image`. */
  input?: Record<string, unknown> | ((context: AIDriverContext) => Record<string, unknown>);
  /** Name of the image field the model expects. Default `image`. */
  imageField?: string;
  /** Poll interval while the prediction runs. Default 1500 ms. */
  pollIntervalMs?: number;
  /** Give up after this many milliseconds. Default 120000. */
  timeoutMs?: number;
}

/**
 * Runs a hosted Replicate model — the practical way to get a genuinely redrawn,
 * exaggerated caricature rather than a filtered photo.
 *
 * ```ts
 * // server route (recommended): keep the token out of the browser
 * const driver = createReplicateDriver({ url: '/api/replicate', version: '<model-version-id>' });
 * engine.setDriver(driver);
 * await engine.process(file);
 * ```
 *
 * Your proxy should forward the JSON body to `https://api.replicate.com/v1/predictions`
 * with the `Authorization: Token …` header attached, and stream the response back.
 */
export function createReplicateDriver(options: ReplicateDriverOptions): AIDriver {
  const {
    version,
    url = 'https://api.replicate.com/v1/predictions',
    apiToken,
    name = 'replicate',
    imageField = 'image',
    pollIntervalMs = 1500,
    timeoutMs = 120000,
  } = options;

  const authHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiToken) headers.Authorization = `Token ${apiToken}`;
    return headers;
  };

  return {
    name,
    async process(input: Blob, context: AIDriverContext): Promise<AIDriverOutput> {
      const image = await blobToBase64(input);
      const extra = typeof options.input === 'function' ? options.input(context) : { ...(options.input ?? {}) };

      context.onProgress(0.15);
      const created = await fetch(url, {
        method: 'POST',
        headers: authHeaders(),
        signal: context.signal,
        body: JSON.stringify({ version, input: { [imageField]: image, ...extra } }),
      });
      if (!created.ok) {
        const detail = await created.text().catch(() => '');
        throw new CaricatureError('DRIVER_FAILED', `Replicate returned HTTP ${created.status}. ${detail.slice(0, 200)}`.trim());
      }

      let prediction = (await created.json()) as {
        id?: string;
        status?: string;
        output?: unknown;
        error?: unknown;
        urls?: { get?: string };
      };

      const started = Date.now();
      while (prediction.status && !['succeeded', 'failed', 'canceled'].includes(prediction.status)) {
        if (Date.now() - started > timeoutMs) {
          throw new CaricatureError('DRIVER_FAILED', `Replicate prediction timed out after ${timeoutMs} ms.`);
        }
        await delay(pollIntervalMs);
        context.onProgress(Math.min(0.9, 0.2 + (Date.now() - started) / timeoutMs));

        const pollUrl = prediction.urls?.get ?? `${url.replace(/\/$/, '')}/${prediction.id ?? ''}`;
        const polled = await fetch(pollUrl, { headers: authHeaders(), signal: context.signal });
        if (!polled.ok) {
          throw new CaricatureError('DRIVER_FAILED', `Replicate polling failed with HTTP ${polled.status}.`);
        }
        prediction = (await polled.json()) as typeof prediction;
      }

      if (prediction.status !== 'succeeded') {
        throw new CaricatureError('DRIVER_FAILED', `Replicate prediction ${prediction.status}: ${String(prediction.error ?? '')}`.trim());
      }

      const output = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
      if (typeof output !== 'string') {
        throw new CaricatureError('DRIVER_FAILED', 'Replicate prediction returned no image URL.');
      }
      context.onProgress(1);
      return output;
    },
  };
}

export interface HuggingFaceDriverOptions {
  /** Repo id, e.g. `instruction-tuning-sd/cartoonizer`. */
  model: string;
  /** HF access token. Prefer a proxy in production. */
  apiToken?: string;
  /** Override for a dedicated Inference Endpoint. */
  endpoint?: string;
  name?: string;
  /** Extra `parameters` sent with the request. */
  parameters?: Record<string, unknown>;
}

/**
 * Calls a HuggingFace image-to-image model through the Inference API.
 *
 * ```ts
 * engine.setDriver(createHuggingFaceDriver({ model: 'owner/cartoonizer', apiToken }));
 * ```
 */
export function createHuggingFaceDriver(options: HuggingFaceDriverOptions): AIDriver {
  const { model, apiToken, endpoint, name = 'huggingface', parameters } = options;
  const url = endpoint ?? `https://api-inference.huggingface.co/models/${model}`;

  return {
    name,
    async process(input: Blob, context: AIDriverContext): Promise<AIDriverOutput> {
      const headers: Record<string, string> = {};
      if (apiToken) headers.Authorization = `Bearer ${apiToken}`;

      context.onProgress(0.25);
      let body: BodyInit = input;
      if (parameters) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify({ inputs: await blobToBase64(input), parameters });
      }

      const response = await fetch(url, { method: 'POST', headers, body, signal: context.signal });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new CaricatureError(
          'DRIVER_FAILED',
          `HuggingFace returned HTTP ${response.status}. ${detail.slice(0, 200)}`.trim(),
        );
      }
      context.onProgress(0.9);

      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const payload = (await response.json()) as Record<string, unknown> | Array<Record<string, unknown>>;
        const first = Array.isArray(payload) ? payload[0] : payload;
        const value = first?.image ?? first?.generated_image ?? first?.output;
        if (typeof value !== 'string') {
          throw new CaricatureError('DRIVER_FAILED', 'HuggingFace response contained no image.');
        }
        context.onProgress(1);
        return value.startsWith('data:') || value.startsWith('http') ? value : `data:image/png;base64,${value}`;
      }
      context.onProgress(1);
      return response.blob();
    },
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
