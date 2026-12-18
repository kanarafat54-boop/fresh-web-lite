import type { FreshSpatialAnchor, PresenceNotificationInput } from "./freshPresenceContract";

export type SpatialRenderMode = "viewer" | "world" | "fallback";

export function resolveSpatialRenderMode(
  anchor: FreshSpatialAnchor,
  anchorsEnabled: boolean,
): SpatialRenderMode {
  if (anchor.mode === "object-locked") return "fallback";
  if (anchor.mode === "world-locked") return anchorsEnabled ? "world" : "fallback";
  return "viewer";
}

export function isSafeSpatialPlacement(anchor: FreshSpatialAnchor): boolean {
  const within = (value: number, min: number, max: number) =>
    Number.isFinite(value) && value >= min && value <= max;
  if (anchor.mode === "world-locked") {
    if (!anchor.anchorId.trim()) return false;
    if (!anchor.position) return true;
    return within(anchor.position.x, -20, 20)
      && within(anchor.position.y, -20, 20)
      && within(anchor.position.z, -20, 20);
  }
  if (anchor.mode === "head-locked") {
    if (!anchor.offset) return true;
    return within(anchor.offset.x, -10, 10)
      && within(anchor.offset.y, -10, 10)
      && within(anchor.offset.z, -10, 10);
  }
  if (anchor.mode === "viewport") {
    return within(anchor.x, 0, 1)
      && within(anchor.y, 0, 1)
      && (anchor.depth === undefined || within(anchor.depth, 0.1, 10));
  }
  return false;
}

type XRReferenceSpaceLike = object;
type XRAnchorLike = { anchorSpace: object; delete: () => void };
type XRViewLike = {
  projectionMatrix: Float32Array;
  transform: { inverse: { matrix: Float32Array } };
};
type XRViewerPoseLike = {
  transform: { matrix: Float32Array };
  views: XRViewLike[];
};
type XRFrameLike = {
  getViewerPose: (space: XRReferenceSpaceLike) => XRViewerPoseLike | null;
  getPose?: (space: object, baseSpace: XRReferenceSpaceLike) => { transform: { matrix: Float32Array } } | null;
  createAnchor?: (pose: unknown, space: XRReferenceSpaceLike) => Promise<XRAnchorLike>;
};
type XRViewportLike = { x: number; y: number; width: number; height: number };
type XRWebGLLayerLike = {
  framebuffer: WebGLFramebuffer | null;
  getViewport: (view: XRViewLike) => XRViewportLike | null;
};
type XRSessionLike = {
  enabledFeatures?: readonly string[];
  requestReferenceSpace: (type: "local" | "viewer") => Promise<XRReferenceSpaceLike>;
  updateRenderState: (state: { baseLayer: XRWebGLLayerLike }) => void;
  requestAnimationFrame: (callback: (time: number, frame: XRFrameLike) => void) => number;
  visibilityState?: string;
  addEventListener: (type: "end" | "visibilitychange", listener: () => void, options?: AddEventListenerOptions) => void;
  end: () => Promise<void>;
};
type XRSystemLike = {
  requestSession: (
    mode: "immersive-ar",
    options: { requiredFeatures: string[]; optionalFeatures: string[] },
  ) => Promise<XRSessionLike>;
};
type SpatialRuntimeGlobals = {
  XRWebGLLayer?: new (session: XRSessionLike, context: WebGLRenderingContext) => XRWebGLLayerLike;
  XRRigidTransform?: new (
    position?: { x: number; y: number; z: number },
    orientation?: { x: number; y: number; z: number; w: number },
  ) => unknown;
};
type SpatialDiagnosticEvent = { stage: string; detail?: string };
type SpatialSessionHandlers = {
  onFallback?: (reason: string) => void;
  onEnded?: () => void;
  onDiagnostic?: (event: SpatialDiagnosticEvent) => void;
};
export type SpatialSessionStartResult =
  | { status: "started"; end: () => Promise<void> }
  | { status: "fallback"; reason: string };

const VERTEX_SHADER = `
attribute vec2 aPosition;
attribute vec2 aUv;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uProjection * uView * uModel * vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform sampler2D uTexture;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uTexture, vUv);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL shader allocation failed");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    throw new Error("WebGL shader compilation failed");
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    throw new Error("WebGL program allocation failed");
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    throw new Error("WebGL program linking failed");
  }
  return program;
}

function multiplyMatrices(a: Float32Array, b: Float32Array): Float32Array {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let value = 0;
      for (let index = 0; index < 4; index += 1) {
        value += a[index * 4 + row] * b[column * 4 + index];
      }
      result[column * 4 + row] = value;
    }
  }
  return result;
}

function translationMatrix(x: number, y: number, z: number): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);
}

function normalizeQuaternion(value?: { x: number; y: number; z: number; w: number }) {
  if (!value) return undefined;
  const length = Math.hypot(value.x, value.y, value.z, value.w);
  if (!Number.isFinite(length) || length < 0.000001) return undefined;
  return {
    x: value.x / length,
    y: value.y / length,
    z: value.z / length,
    w: value.w / length,
  };
}

function createCardCanvas(notification: PresenceNotificationInput): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas is unavailable");
  context.fillStyle = "rgba(15, 23, 42, 0.94)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "rgba(148, 163, 184, 0.55)";
  context.lineWidth = 8;
  context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  context.fillStyle = "#f8fafc";
  context.font = "bold 54px system-ui, sans-serif";
  context.textBaseline = "top";
  context.fillText(notification.title.slice(0, 120), 48, 48, 920);
  context.fillStyle = "#cbd5e1";
  context.font = "36px system-ui, sans-serif";
  const words = (notification.message ?? "").slice(0, 500).split(/\s+/);
  let line = "";
  let y = 142;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width > 910 && line) {
      context.fillText(line, 48, y, 920);
      line = word;
      y += 52;
      if (y > 420) break;
    } else {
      line = candidate;
    }
  }
  if (line && y <= 420) context.fillText(line, 48, y, 920);
  return canvas;
}

function drawCard(
  gl: WebGLRenderingContext,
  program: WebGLProgram,
  buffer: WebGLBuffer,
  texture: WebGLTexture,
  projection: Float32Array,
  view: Float32Array,
  model: Float32Array,
) {
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const position = gl.getAttribLocation(program, "aPosition");
  const uv = gl.getAttribLocation(program, "aUv");
  gl.enableVertexAttribArray(position);
  gl.enableVertexAttribArray(uv);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0);
  gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 16, 8);
  gl.uniformMatrix4fv(gl.getUniformLocation(program, "uProjection"), false, projection);
  gl.uniformMatrix4fv(gl.getUniformLocation(program, "uView"), false, view);
  gl.uniformMatrix4fv(gl.getUniformLocation(program, "uModel"), false, model);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(gl.getUniformLocation(program, "uTexture"), 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function makeTexture(gl: WebGLRenderingContext, canvas: HTMLCanvasElement): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) throw new Error("WebGL texture allocation failed");
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  return texture;
}

/**
 * Starts only from a direct user gesture. The browser owns the AR permission
 * prompt; no separate camera, microphone, location or motion permission is used.
 */
export async function startFreshPresenceSpatialSession(
  notification: PresenceNotificationInput,
  handlers: SpatialSessionHandlers = {},
): Promise<SpatialSessionStartResult> {
  const runtime = typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { xr?: XRSystemLike }).xr;
  const globals = globalThis as unknown as SpatialRuntimeGlobals;
  const XRWebGLLayer = globals.XRWebGLLayer;
  const XRRigidTransform = globals.XRRigidTransform;
  const diagnostic = (stage: string, detail?: string) => {
    try { handlers.onDiagnostic?.({ stage, detail: detail?.slice(0, 180) }); } catch { /* Diagnostics must never interrupt AR startup or rendering. */ }
  };
  diagnostic("preflight.started");
  if (notification.spatialAnchor && !isSafeSpatialPlacement(notification.spatialAnchor)) {
    const reason = "This spatial position is outside the supported safe range; the 2D notification remains available.";
    diagnostic("preflight.rejected", "unsafe spatial placement");
    handlers.onFallback?.(reason);
    return { status: "fallback", reason };
  }

  if (!runtime?.requestSession || !XRWebGLLayer || !XRRigidTransform) {
    const reason = "This browser cannot start the Fresh Presence AR renderer; the 2D notification remains available.";
    diagnostic("preflight.rejected", "WebXR session or required XR constructors unavailable");
    handlers.onFallback?.(reason);
    return { status: "fallback", reason };
  }

  if (typeof document === "undefined") {
    const reason = "The AR renderer requires a browser document; the 2D notification remains available.";
    diagnostic("preflight.rejected", "document unavailable");
    handlers.onFallback?.(reason);
    return { status: "fallback", reason };
  }

  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, preserveDrawingBuffer: false });
  if (!gl || typeof (gl as WebGLRenderingContext & { makeXRCompatible?: () => Promise<void> }).makeXRCompatible !== "function") {
    const reason = "WebGL is unavailable for AR rendering; the 2D notification remains available.";
    diagnostic("preflight.rejected", "WebGL or makeXRCompatible unavailable");
    handlers.onFallback?.(reason);
    return { status: "fallback", reason };
  }

  // Call requestSession before the first await so the browser's user-activation
  // requirement is preserved when this function is invoked by a button click.
  let sessionPromise: Promise<XRSessionLike>;
  diagnostic("session.request.started", "mode=immersive-ar; required=local; optional=anchors");
  try {
    sessionPromise = runtime.requestSession("immersive-ar", {
      requiredFeatures: ["local"],
      optionalFeatures: ["anchors"],
    });
  } catch (error) {
    diagnostic("session.request.threw", error instanceof Error ? error.name : "unknown error");
    const reason = "The browser rejected the AR request; the 2D notification remains available.";
    handlers.onFallback?.(reason);
    return { status: "fallback", reason };
  }

  let session: XRSessionLike;
  try {
    session = await sessionPromise;
    diagnostic("session.request.resolved", `visibility=${session.visibilityState ?? "unknown"}`);
  } catch (error) {
    diagnostic("session.request.rejected", error instanceof Error ? error.name : "unknown error");
    const reason = "AR permission was declined or the device could not start a session; the 2D notification remains available.";
    handlers.onFallback?.(reason);
    return { status: "fallback", reason };
  }

  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  let texture: WebGLTexture | null = null;
  let anchor: XRAnchorLike | null = null;
  let ended = false;
  let anchorPending = false;
  let fallbackReported = false;
  let frameCount = 0;
  let poseCount = 0;
  let firstFrameReported = false;
  let firstPoseReported = false;
  let nullViewerPoseReported = false;
  let anchorPoseReported = false;
  let anchorPoseNullReported = false;
  let cardDrawReported = false;
  const diagnosticOnceAnchorPose = () => {
    if (!anchorPoseReported) { anchorPoseReported = true; diagnostic("anchor.pose.available"); }
  };
  const diagnosticOnceAnchorPoseNull = () => {
    if (!anchorPoseNullReported) { anchorPoseNullReported = true; diagnostic("anchor.pose.null"); }
  };
  const diagnosticOnceCardDrawn = () => {
    if (!cardDrawReported) { cardDrawReported = true; diagnostic("render.card-drawn"); }
  };

  const cleanup = () => {
    if (ended) return;
    ended = true;
    diagnostic("session.ended", `frames=${frameCount}; viewerPoses=${poseCount}`);
    try { anchor?.delete(); } catch { /* Anchor cleanup must not block graphics cleanup. */ }
    anchor = null;
    try { if (texture) gl.deleteTexture(texture); } catch { /* Context may already be lost. */ }
    try { if (buffer) gl.deleteBuffer(buffer); } catch { /* Context may already be lost. */ }
    try { if (program) gl.deleteProgram(program); } catch { /* Context may already be lost. */ }
    try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); } catch { /* Context may already be lost. */ }
    handlers.onEnded?.();
  };

  const end = async () => {
    if (ended) return;
    try {
      await session.end();
    } catch {
      // Cleanup still runs if the browser rejects an end request.
    }
    cleanup();
  };

  const fallback = (reason: string) => {
    diagnostic("renderer.fallback", reason);
    if (!fallbackReported) {
      fallbackReported = true;
      handlers.onFallback?.(reason);
    }
    void end();
  };

  session.addEventListener("end", cleanup, { once: true });
  session.addEventListener("visibilitychange", () => {
    diagnostic("session.visibility", session.visibilityState ?? "unknown");
  });
  diagnostic("session.active", `visibility=${session.visibilityState ?? "unknown"}; features=${(session.enabledFeatures ?? []).join(",") || "not-reported"}`);
  canvas.addEventListener("webglcontextlost", () => {
    fallback("The AR graphics context was lost; the 2D notification remains available.");
  }, { once: true });

  try {
    diagnostic("graphics.compatibility.started");
    await (gl as WebGLRenderingContext & { makeXRCompatible: () => Promise<void> }).makeXRCompatible();
    diagnostic("graphics.compatibility.ready");
    const layer = new XRWebGLLayer(session, gl);
    diagnostic("graphics.layer.created");
    session.updateRenderState({ baseLayer: layer });
    diagnostic("graphics.layer.attached");
    diagnostic("reference-space.request.started", "local");
    const localSpace = await session.requestReferenceSpace("local");
    diagnostic("reference-space.ready", "local");
    program = createProgram(gl);
    buffer = gl.createBuffer();
    if (!buffer) throw new Error("WebGL buffer allocation failed");
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -0.62, -0.30, 0, 0,
       0.62, -0.30, 1, 0,
      -0.62,  0.30, 0, 1,
       0.62,  0.30, 1, 1,
    ]), gl.STATIC_DRAW);
    texture = makeTexture(gl, createCardCanvas(notification));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const spatialAnchor = notification.spatialAnchor;
    const anchorsEnabled = Boolean(session.enabledFeatures?.includes("anchors"));
    diagnostic("features.negotiated", `anchors=${anchorsEnabled}; enabled=${(session.enabledFeatures ?? []).join(",") || "not-reported"}`);
    const mode = spatialAnchor ? resolveSpatialRenderMode(spatialAnchor, anchorsEnabled) : "viewer";
    if (mode === "fallback") {
      fallback("This AR session does not expose world anchors for this notification; the 2D notification remains available.");
      return { status: "fallback", reason: "World anchors are unavailable in this AR session." };
    }

    const renderFrame = (_time: number, frame: XRFrameLike) => {
      if (ended) return;
      frameCount += 1;
      if (!firstFrameReported) {
        firstFrameReported = true;
        diagnostic("frame.first-delivered");
      }
      try {
        const viewerPose = frame.getViewerPose(localSpace);
        if (viewerPose) {
          poseCount += 1;
          if (!firstPoseReported) {
            firstPoseReported = true;
            diagnostic("pose.viewer.available", `views=${viewerPose.views.length}`);
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

          if (mode === "world" && !anchor && !anchorPending && spatialAnchor?.mode === "world-locked") {
            anchorPending = true;
            diagnostic("anchor.create.started", `feature=${anchorsEnabled}; frameCreateAnchor=${Boolean(frame.createAnchor)}`);
            const position = spatialAnchor.position ?? { x: 0, y: 0, z: -1.5 };
            const transform = new XRRigidTransform(position, normalizeQuaternion(spatialAnchor.orientation));
            if (!frame.createAnchor) {
              fallback("The browser does not implement XR anchors; the 2D notification remains available.");
            } else {
              void frame.createAnchor(transform, localSpace).then((created) => {
                diagnostic("anchor.create.resolved");
                if (ended) created.delete();
                else anchor = created;
              }).catch((error) => {
                diagnostic("anchor.create.rejected", error instanceof Error ? error.name : "unknown error");
                if (!ended) fallback("The device could not establish a world anchor; the 2D notification remains available.");
              });
            }
          }

          for (const view of viewerPose.views) {
            const viewport = layer.getViewport(view);
            if (!viewport || !program || !buffer || !texture) continue;
            gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height);
            let model: Float32Array | undefined;

            if (mode === "world" && anchor && !frame.getPose) {
              diagnosticOnceAnchorPoseNull();
              diagnostic("anchor.pose.unavailable", "XRFrame.getPose is not implemented.");
            } else if (mode === "world" && anchor && frame.getPose) {
              const anchorPose = frame.getPose(anchor.anchorSpace, localSpace);
              if (anchorPose) {
                model = anchorPose.transform.matrix;
                diagnosticOnceAnchorPose();
              } else {
                diagnosticOnceAnchorPoseNull();
              }
            } else if (mode === "viewer") {
              let offset = { x: 0, y: 0, z: -1.5 };
              if (spatialAnchor?.mode === "head-locked" && spatialAnchor.offset) offset = spatialAnchor.offset;
              if (spatialAnchor?.mode === "viewport") {
                offset = {
                  x: (spatialAnchor.x - 0.5) * 1.35,
                  y: (0.5 - spatialAnchor.y) * 0.8,
                  z: -(spatialAnchor.depth ?? 1.5),
                };
              }
              model = multiplyMatrices(viewerPose.transform.matrix, translationMatrix(offset.x, offset.y, offset.z));
            }

            if (model) {
              drawCard(gl, program, buffer, texture, view.projectionMatrix, view.transform.inverse.matrix, model);
              diagnosticOnceCardDrawn();
            }
          }
        } else if (!nullViewerPoseReported) {
          nullViewerPoseReported = true;
          diagnostic("pose.viewer.null", "The first XR frame had no viewer pose.");
        }
        if (!ended) session.requestAnimationFrame(renderFrame);
      } catch (error) {
        diagnostic("frame.error", error instanceof Error ? error.name : "unknown error");
        fallback("The AR renderer stopped unexpectedly; the 2D notification remains available.");
      }
    };

    session.requestAnimationFrame(renderFrame);
    diagnostic("renderer.initialized", "First XR frame is pending.");
    return { status: "started", end };
  } catch (error) {
    diagnostic("renderer.initialization.error", error instanceof Error ? error.name : "unknown error");
    fallback("The AR renderer could not initialize; the 2D notification remains available.");
    return { status: "fallback", reason: "The AR renderer could not initialize." };
  }
}
