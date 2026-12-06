export const ASCII_SHADER_VERTEX_SOURCE = `
attribute vec2 aPosition;
varying vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`.trim()

export const ASCII_SHADER_FRAGMENT_SOURCE = `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform float uDpr;
uniform sampler2D uImageTex;
uniform vec2 uImageSize;
uniform float uImageMix;
uniform sampler2D uAsciiAtlas;
uniform float uCharsetLength;
uniform float uCharacterSize;
uniform float uAsciiIntensity;
uniform float uImageBlur;
uniform float uNoiseIntensity;
uniform float uBloomIntensity;
uniform float uDistortionStrength;
uniform float uParallaxStrength;
uniform vec2 uPointer;
uniform float uShowGrid;
uniform float uGridOpacity;
uniform float uLightMode;
uniform vec3 uColorDeepNavy;
uniform vec3 uColorMidnightBlue;
uniform vec3 uColorSteelBlue;
uniform vec3 uColorLuminousLime;
uniform vec3 uColorMutedAmber;
uniform vec3 uColorSoftWhite;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float fbm(vec2 p) {
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  float value = 0.0;
  float amp = 0.54;
  value += amp * snoise(p);
  p = rot * p * 2.02 + vec2(17.1, 31.7);
  amp *= 0.5;
  value += amp * snoise(p);
  p = rot * p * 2.04 + vec2(-11.4, 23.2);
  amp *= 0.5;
  value += amp * snoise(p);
  return value;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float luminance(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec2 coverUv(vec2 uv, vec2 canvasRes, vec2 texRes) {
  float canvasAspect = canvasRes.x / max(canvasRes.y, 1.0);
  float texAspect = texRes.x / max(texRes.y, 1.0);
  vec2 scale = vec2(1.0);
  if (canvasAspect > texAspect) {
    scale.y = texAspect / canvasAspect;
  } else {
    scale.x = canvasAspect / texAspect;
  }
  return (uv - 0.5) * scale + 0.5;
}

vec2 transformImageUv(vec2 uv, float t) {
  vec2 fitted = coverUv(uv, uResolution, uImageSize);
  vec2 centered = fitted - 0.5;

  // Seamless breathing scale strictly within [1.00, 1.04]
  float breathe = 1.02 + 0.02 * sin(t * 0.34);
  centered /= breathe;

  // Gentle perspective tilt & pointer parallax independent of ASCII grid
  float persp = 1.0 + dot(centered, uPointer) * (0.04 * uParallaxStrength);
  centered *= persp;

  vec2 drift = vec2(
    sin(t * 0.18) * 0.0085 + sin(t * 0.09 + 1.1) * 0.004,
    cos(t * 0.14 + 0.5) * 0.0065
  );
  vec2 parallaxOffset = uPointer * (0.024 * uParallaxStrength);

  vec2 warp = vec2(
    snoise(fitted * 1.7 + vec2(t * 0.055, -t * 0.032)),
    snoise(fitted * 1.7 + vec2(-t * 0.042 + 4.7, t * 0.048))
  ) * (0.020 * uDistortionStrength);

  return centered + 0.5 + drift + parallaxOffset + warp;
}

vec3 sampleBlurredImage(vec2 uv, float blurAmount) {
  vec2 clamped = clamp(uv, vec2(0.002), vec2(0.998));
  float radius = blurAmount * 0.036;
  if (radius < 0.0004) {
    return texture2D(uImageTex, clamped).rgb;
  }

  float aspect = uResolution.y / max(uResolution.x, 1.0);
  vec2 r = vec2(radius * aspect, radius);
  vec2 rInner = r * 0.48;

  vec3 sum = texture2D(uImageTex, clamped).rgb * 0.20;

  sum += texture2D(uImageTex, clamp(clamped + vec2(rInner.x, 0.0), 0.002, 0.998)).rgb * 0.10;
  sum += texture2D(uImageTex, clamp(clamped - vec2(rInner.x, 0.0), 0.002, 0.998)).rgb * 0.10;
  sum += texture2D(uImageTex, clamp(clamped + vec2(0.0, rInner.y), 0.002, 0.998)).rgb * 0.10;
  sum += texture2D(uImageTex, clamp(clamped - vec2(0.0, rInner.y), 0.002, 0.998)).rgb * 0.10;

  sum += texture2D(uImageTex, clamp(clamped + vec2(r.x, 0.0), 0.002, 0.998)).rgb * 0.05;
  sum += texture2D(uImageTex, clamp(clamped - vec2(r.x, 0.0), 0.002, 0.998)).rgb * 0.05;
  sum += texture2D(uImageTex, clamp(clamped + vec2(0.0, r.y), 0.002, 0.998)).rgb * 0.05;
  sum += texture2D(uImageTex, clamp(clamped - vec2(0.0, r.y), 0.002, 0.998)).rgb * 0.05;

  vec2 d = r * 0.70710678;
  sum += texture2D(uImageTex, clamp(clamped + vec2(d.x, d.y), 0.002, 0.998)).rgb * 0.05;
  sum += texture2D(uImageTex, clamp(clamped + vec2(-d.x, d.y), 0.002, 0.998)).rgb * 0.05;
  sum += texture2D(uImageTex, clamp(clamped + vec2(d.x, -d.y), 0.002, 0.998)).rgb * 0.05;
  sum += texture2D(uImageTex, clamp(clamped + vec2(-d.x, -d.y), 0.002, 0.998)).rgb * 0.05;

  return sum;
}

vec4 evaluateOrganicField(vec2 uv, float t) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  vec2 q = vec2(
    fbm(p * 1.15 + vec2(t * 0.038, -t * 0.025)),
    fbm(p * 1.15 + vec2(5.2 - t * 0.03, 1.7 + t * 0.032))
  );
  vec2 warped = p + q * (0.34 * uDistortionStrength);

  // Asymmetric left atmospheric haze vs deep right navy backdrop
  float leftWash = smoothstep(0.56, -0.52, warped.x);

  vec2 cSteel = vec2(
    -0.42 + 0.09 * sin(t * 0.13 + 0.4),
    -0.12 + 0.10 * cos(t * 0.11)
  );
  vec2 cLime = vec2(
    -0.02 + 0.09 * cos(t * 0.20 + 0.8),
    0.15 + 0.07 * sin(t * 0.17 + 0.3)
  );
  vec2 cAmber = vec2(
    -0.16 + 0.08 * sin(t * 0.18 + 2.1),
    0.13 + 0.06 * cos(t * 0.15 + 1.0)
  );

  float wSteel = exp(-dot(warped - cSteel, warped - cSteel) * (1.25 + 0.18 * cos(t * 0.14)));
  float wLime = exp(-dot(warped - cLime, warped - cLime) * (4.8 + 0.9 * sin(t * 0.24 + 0.7)));
  float wAmber = exp(-dot(warped - cAmber, warped - cAmber) * (5.2 + 0.9 * cos(t * 0.22 + 1.6)));

  float flow = 0.5 + 0.5 * snoise(warped * 1.45 + vec2(t * 0.045, t * 0.028));

  vec3 color = mix(uColorDeepNavy, uColorMidnightBlue, clamp(leftWash * 0.85 + flow * 0.15, 0.0, 1.0));
  color = mix(color, uColorSteelBlue, clamp(wSteel * 0.56 * (0.4 + 0.6 * leftWash), 0.0, 0.64));

  float energy = clamp(wLime * 0.55 + wAmber * 0.45 + wSteel * 0.28 + flow * 0.14, 0.0, 1.0);
  return vec4(color, energy);
}

void main() {
  float t = uTime;
  vec2 radial = vUv - 0.5;

  vec4 field = evaluateOrganicField(vUv, t);
  vec3 fieldColor = field.rgb;

  vec2 imgUv = transformImageUv(vUv, t);
  vec3 blurredImg = sampleBlurredImage(imgUv, uImageBlur);
  float imgLum = luminance(blurredImg);

  // Subtle chromatic light diffusion on luminous peaks
  float chromaSpread = 0.008 * (0.35 + uBloomIntensity);
  float bloomBlur = clamp(uImageBlur + 0.24, 0.0, 1.0);
  vec2 chromaAxis = vec2(0.85 + 0.15 * cos(t * 0.14), -0.18 + 0.18 * sin(t * 0.11));
  vec3 chromaR = sampleBlurredImage(transformImageUv(vUv + chromaAxis * chromaSpread, t), bloomBlur);
  vec3 chromaB = sampleBlurredImage(transformImageUv(vUv - chromaAxis * chromaSpread, t), bloomBlur);
  vec3 diffusedImg = vec3(chromaR.r, blurredImg.g, chromaB.b);

  float brightAura = smoothstep(0.24, 0.86, imgLum);
  float peakMask = smoothstep(0.38, 0.92, imgLum);

  // Living prismatic tint shifting muted amber -> luminous lime -> soft steel-white
  float prismWave = (vUv.x - 0.44) * 5.2 + 0.45 * sin(t * 0.28 + vUv.y * 2.8) + 0.25 * snoise(vUv * 3.0 + t * 0.08);
  vec3 prismTint = mix(
    uColorMutedAmber,
    uColorLuminousLime,
    smoothstep(-0.65, 0.12, prismWave)
  );
  prismTint = mix(
    prismTint,
    mix(uColorSteelBlue, uColorSoftWhite, 0.45),
    smoothstep(0.18, 0.95, prismWave) * 0.58
  );

  vec3 litImage;
  if (uLightMode < 0.5) {
    // Keep the dark silhouette clearly darker than the steel-blue atmospheric field
    vec3 sceneBase = mix(fieldColor, blurredImg, 0.78 * uImageMix);
    // Modulate glowing regions with living prismatic lime/amber light without clipping to white
    vec3 prismGlow = mix(blurredImg, prismTint * (0.42 + imgLum * 0.62), 0.46);
    litImage = mix(sceneBase, prismGlow, clamp(brightAura * 0.88, 0.0, 0.92));
    litImage += diffusedImg * prismTint * (peakMask * 0.26 * uBloomIntensity);
    // Soft filmic shoulder so bright aura stays rich & saturated behind crisp ASCII glyphs
    litImage = litImage / (vec3(1.0) + litImage * 0.42);
  } else {
    vec3 tinted = mix(
      fieldColor,
      mix(uColorSteelBlue, uColorSoftWhite, brightAura * 0.48),
      brightAura * 0.45 * uImageMix
    );
    litImage = mix(fieldColor, tinted, 0.76);
    litImage = mix(litImage, prismTint, peakMask * 0.16 * uBloomIntensity);
  }

  // Independent luminance-driven ASCII character grid
  float cellH = max(6.0, uCharacterSize) * uDpr;
  float cellW = cellH * 0.72;
  vec2 cellSize = vec2(cellW, cellH);

  vec2 asciiParallaxPx = uPointer * (5.0 * uParallaxStrength * uDpr);
  vec2 asciiCoord = gl_FragCoord.xy + asciiParallaxPx;
  vec2 cellIdx = floor(asciiCoord / cellSize);
  vec2 cellLocal = fract(asciiCoord / cellSize);
  vec2 cellCenterUv = clamp(
    ((cellIdx + 0.5) * cellSize - asciiParallaxPx) / max(uResolution, vec2(1.0)),
    0.001,
    0.999
  );

  vec3 cellBlurred = sampleBlurredImage(
    transformImageUv(cellCenterUv, t),
    clamp(uImageBlur * 0.85, 0.0, 1.0)
  );
  float cellImgLum = luminance(cellBlurred);

  // Smooth organic luminance drift across cells so glyphs stay varied and alive
  float cellNoiseA = snoise(cellIdx * 0.18 + vec2(t * 0.18, -t * 0.11));
  float cellNoiseB = snoise(cellIdx * 0.42 + vec2(-t * 0.12 + 3.1, t * 0.15));
  float cellVariation = (cellNoiseA * 0.65 + cellNoiseB * 0.35);

  float modulatedLum = clamp(
    cellImgLum + cellVariation * 0.18 * smoothstep(0.14, 0.55, cellImgLum),
    0.0,
    1.0
  );

  // Strictly concentrate visible characters in illuminated zones and dissolve into dark silhouette/void
  float visibility = smoothstep(0.22, 0.62, modulatedLum);
  float charCount = max(2.0, uCharsetLength);
  float glyphProgress = clamp(
    smoothstep(0.20, 0.86, modulatedLum) + cellNoiseB * 0.14 * visibility,
    0.0,
    0.999
  );
  float glyphIndex = floor(glyphProgress * charCount);

  vec2 atlasUv = vec2(
    (glyphIndex + clamp(cellLocal.x, 0.03, 0.97)) / charCount,
    clamp(cellLocal.y, 0.03, 0.97)
  );
  float glyphAlpha = texture2D(uAsciiAtlas, atlasUv).a;

  vec3 glyphColor = uLightMode < 0.5
    ? mix(uColorSoftWhite, mix(uColorLuminousLime, uColorSoftWhite, 0.72), 0.35)
    : mix(uColorSteelBlue, uColorSoftWhite, smoothstep(0.26, 0.86, modulatedLum));

  float glyphMask = glyphAlpha * visibility * uAsciiIntensity;
  vec3 composed;
  if (uLightMode < 0.5) {
    composed = mix(litImage, glyphColor, clamp(glyphMask * 0.92, 0.0, 0.96));
    composed += glyphColor * (glyphMask * smoothstep(0.58, 0.96, modulatedLum) * 0.16 * (0.35 + uBloomIntensity));
  } else {
    composed = mix(litImage, glyphColor, clamp(glyphMask * 0.72, 0.0, 0.82));
  }

  // Editorial architectural frame hairlines (clean framing columns & header/footer guides)
  if (uShowGrid > 0.5 && uGridOpacity > 0.001) {
    float pxX = 1.0 / max(uResolution.x, 1.0);
    float pxY = 1.0 / max(uResolution.y, 1.0);
    float lineW = max(1.0, uDpr * 0.85);

    float vLeft = 1.0 - smoothstep(0.0, pxX * lineW * 1.2, abs(vUv.x - 0.302));
    float vRight = 1.0 - smoothstep(0.0, pxX * lineW * 1.2, abs(vUv.x - 0.698));
    float hTop = 1.0 - smoothstep(0.0, pxY * lineW * 1.2, abs(vUv.y - 0.902));
    float hBottom = 1.0 - smoothstep(0.0, pxY * lineW * 1.2, abs(vUv.y - 0.088));

    float frameLines = max(max(vLeft, vRight), max(hTop, hBottom));
    float cornerBoost = (max(vLeft, vRight) * max(hTop, hBottom)) * 0.65;
    float edgeMask = 1.0 - smoothstep(0.45, 0.98, length(radial * vec2(1.05, 1.0)));

    vec3 gridColor = mix(uColorSoftWhite, uColorSteelBlue, uLightMode);
    float gridAlpha = (frameLines * 0.72 + cornerBoost) * uGridOpacity * (0.45 + 0.55 * edgeMask);
    composed = mix(composed, gridColor, clamp(gridAlpha, 0.0, 0.34));
  }

  // Soft edge falloff keeping right telemetry & outer margins deep and legible
  float vig = smoothstep(0.36, 0.99, length(radial * vec2(1.10, 1.04)));
  float rightVoid = smoothstep(0.60, 0.95, vUv.x) * (1.0 - brightAura * 0.75);
  if (uLightMode < 0.5) {
    composed = mix(composed, uColorDeepNavy, clamp(vig * 0.48 + rightVoid * 0.44, 0.0, 0.80));
  } else {
    composed = mix(composed, uColorDeepNavy, vig * 0.36);
  }

  // Fine luminous procedural film grain catching the misty atmospheric highlights
  if (uNoiseIntensity > 0.0005) {
    float grainPhase = t * 5.0;
    float f0 = floor(grainPhase);
    float f1 = f0 + 1.0;
    float fracT = smoothstep(0.0, 1.0, fract(grainPhase));
    float g0 = hash12(gl_FragCoord.xy + vec2(f0 * 13.7, f0 * 7.3));
    float g1 = hash12(gl_FragCoord.xy + vec2(f1 * 13.7, f1 * 7.3));
    float grain = (mix(g0, g1, fracT) - 0.5) * 2.0;
    float mistCatch = 0.45 + 1.15 * smoothstep(0.08, 0.58, imgLum + field.a * 0.25);
    composed += vec3(grain * uNoiseIntensity * 0.58 * mistCatch);
  }

  gl_FragColor = vec4(clamp(composed, 0.0, 1.0), 1.0);
}
`.trim()

export interface ASCIIShaderUniforms {
  uTime: WebGLUniformLocation | null
  uResolution: WebGLUniformLocation | null
  uDpr: WebGLUniformLocation | null
  uImageTex: WebGLUniformLocation | null
  uImageSize: WebGLUniformLocation | null
  uImageMix: WebGLUniformLocation | null
  uAsciiAtlas: WebGLUniformLocation | null
  uCharsetLength: WebGLUniformLocation | null
  uCharacterSize: WebGLUniformLocation | null
  uAsciiIntensity: WebGLUniformLocation | null
  uImageBlur: WebGLUniformLocation | null
  uNoiseIntensity: WebGLUniformLocation | null
  uBloomIntensity: WebGLUniformLocation | null
  uDistortionStrength: WebGLUniformLocation | null
  uParallaxStrength: WebGLUniformLocation | null
  uPointer: WebGLUniformLocation | null
  uShowGrid: WebGLUniformLocation | null
  uGridOpacity: WebGLUniformLocation | null
  uLightMode: WebGLUniformLocation | null
  uColorDeepNavy: WebGLUniformLocation | null
  uColorMidnightBlue: WebGLUniformLocation | null
  uColorSteelBlue: WebGLUniformLocation | null
  uColorLuminousLime: WebGLUniformLocation | null
  uColorMutedAmber: WebGLUniformLocation | null
  uColorSoftWhite: WebGLUniformLocation | null
}

export interface CompiledShaderPipeline {
  program: WebGLProgram
  vertexShader: WebGLShader
  fragmentShader: WebGLShader
  positionBuffer: WebGLBuffer
  positionAttribute: number
  uniforms: ASCIIShaderUniforms
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export function createShaderPipeline(
  gl: WebGLRenderingContext
): CompiledShaderPipeline | null {
  const vertexShader = compileShader(
    gl,
    gl.VERTEX_SHADER,
    ASCII_SHADER_VERTEX_SOURCE
  )
  const fragmentShader = compileShader(
    gl,
    gl.FRAGMENT_SHADER,
    ASCII_SHADER_FRAGMENT_SOURCE
  )
  if (!vertexShader || !fragmentShader) {
    if (vertexShader) gl.deleteShader(vertexShader)
    if (fragmentShader) gl.deleteShader(fragmentShader)
    return null
  }

  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vertexShader)
    gl.deleteShader(fragmentShader)
    return null
  }

  gl.attachShader(program, vertexShader)
  gl.attachShader(program, fragmentShader)
  gl.linkProgram(program)

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    gl.deleteShader(vertexShader)
    gl.deleteShader(fragmentShader)
    return null
  }

  const positionBuffer = gl.createBuffer()
  if (!positionBuffer) {
    gl.deleteProgram(program)
    gl.deleteShader(vertexShader)
    gl.deleteShader(fragmentShader)
    return null
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  )

  const positionAttribute = gl.getAttribLocation(program, "aPosition")

  return {
    program,
    vertexShader,
    fragmentShader,
    positionBuffer,
    positionAttribute,
    uniforms: {
      uTime: gl.getUniformLocation(program, "uTime"),
      uResolution: gl.getUniformLocation(program, "uResolution"),
      uDpr: gl.getUniformLocation(program, "uDpr"),
      uImageTex: gl.getUniformLocation(program, "uImageTex"),
      uImageSize: gl.getUniformLocation(program, "uImageSize"),
      uImageMix: gl.getUniformLocation(program, "uImageMix"),
      uAsciiAtlas: gl.getUniformLocation(program, "uAsciiAtlas"),
      uCharsetLength: gl.getUniformLocation(program, "uCharsetLength"),
      uCharacterSize: gl.getUniformLocation(program, "uCharacterSize"),
      uAsciiIntensity: gl.getUniformLocation(program, "uAsciiIntensity"),
      uImageBlur: gl.getUniformLocation(program, "uImageBlur"),
      uNoiseIntensity: gl.getUniformLocation(program, "uNoiseIntensity"),
      uBloomIntensity: gl.getUniformLocation(program, "uBloomIntensity"),
      uDistortionStrength: gl.getUniformLocation(
        program,
        "uDistortionStrength"
      ),
      uParallaxStrength: gl.getUniformLocation(program, "uParallaxStrength"),
      uPointer: gl.getUniformLocation(program, "uPointer"),
      uShowGrid: gl.getUniformLocation(program, "uShowGrid"),
      uGridOpacity: gl.getUniformLocation(program, "uGridOpacity"),
      uLightMode: gl.getUniformLocation(program, "uLightMode"),
      uColorDeepNavy: gl.getUniformLocation(program, "uColorDeepNavy"),
      uColorMidnightBlue: gl.getUniformLocation(program, "uColorMidnightBlue"),
      uColorSteelBlue: gl.getUniformLocation(program, "uColorSteelBlue"),
      uColorLuminousLime: gl.getUniformLocation(program, "uColorLuminousLime"),
      uColorMutedAmber: gl.getUniformLocation(program, "uColorMutedAmber"),
      uColorSoftWhite: gl.getUniformLocation(program, "uColorSoftWhite"),
    },
  }
}

export function disposeShaderPipeline(
  gl: WebGLRenderingContext,
  pipeline: CompiledShaderPipeline | null
): void {
  if (!pipeline) return
  gl.bindBuffer(gl.ARRAY_BUFFER, null)
  gl.useProgram(null)
  gl.deleteBuffer(pipeline.positionBuffer)
  gl.deleteProgram(pipeline.program)
  gl.deleteShader(pipeline.vertexShader)
  gl.deleteShader(pipeline.fragmentShader)
}
