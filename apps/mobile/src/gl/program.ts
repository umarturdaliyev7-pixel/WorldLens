import type { ExpoWebGLRenderingContext } from "expo-gl";

export type GL = ExpoWebGLRenderingContext;
type Value = number | readonly number[] | Float32Array;

/** A compiled pair of shaders with its inputs by name */
export class Program {
  private program: WebGLProgram;
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private attributes = new Map<string, number>();

  constructor(
    private gl: GL,
    vertex: string,
    fragment: string,
  ) {
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, "precision highp float;\n" + source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "program");
    this.program = program;
  }

  use() {
    this.gl.useProgram(this.program);
  }

  /** One number, or a list of 2, 3, 4 or 9 (a matrix, column by column) */
  set(name: string, value: Value) {
    const { gl } = this;
    if (!this.uniforms.has(name)) this.uniforms.set(name, gl.getUniformLocation(this.program, name));
    const at = this.uniforms.get(name);
    if (!at) return;
    if (typeof value === "number") gl.uniform1f(at, value);
    else if (value.length === 9) gl.uniformMatrix3fv(at, false, Array.from(value));
    else if (value.length === 2) gl.uniform2f(at, value[0], value[1]);
    else if (value.length === 3) gl.uniform3f(at, value[0], value[1], value[2]);
    else gl.uniform4f(at, value[0], value[1], value[2], value[3]);
  }

  /** Which picture a sampler reads */
  sampler(name: string, unit: number) {
    const { gl } = this;
    const at = gl.getUniformLocation(this.program, name);
    if (at) gl.uniform1i(at, unit);
  }

  /** Reads numbers from the bound buffer: name, how many, from which position. Everything counted in numbers. */
  read(stride: number, ...fields: [name: string, size: number, offset: number][]) {
    const { gl } = this;
    for (const [name, size, offset] of fields) {
      if (!this.attributes.has(name)) this.attributes.set(name, gl.getAttribLocation(this.program, name));
      const at = this.attributes.get(name)!;
      if (at < 0) continue;
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
    }
  }

  /** Other programs have fewer inputs, and an open one without data stops the drawing on some phones. */
  done() {
    for (const at of this.attributes.values()) if (at >= 0) this.gl.disableVertexAttribArray(at);
  }
}

export function buffer(gl: GL, data: Float32Array): WebGLBuffer {
  const b = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return b;
}
