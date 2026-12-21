// Real three.js r187, except WebGLRenderer (no GL in Node): a fake that still walks the scene each render.
export * from 'three-real';
import * as T from 'three-real';
export class WebGLRenderer {
  constructor(p = {}) {
    this.domElement = p.canvas; this.shadowMap = { enabled: false, type: 0 };
    this.info = { render: { calls: 0, triangles: 0 } }; this.toneMapping = 0; this.toneMappingExposure = 1;
    this.outputColorSpace = 'srgb'; this.renders = 0; this._pr = 1;
  }
  setPixelRatio(v) { this._pr = v; } getPixelRatio() { return this._pr; } setSize() {} dispose() {} compile() {} setClearColor() {}
  render(scene, camera) {
    this.renders++;
    scene.updateMatrixWorld();
    let calls = 0, nan = null;
    scene.traverseVisible(o => {
      if (o.isMesh || o.isPoints || o.isSprite || o.isLine) calls++;
      if (!nan && (Number.isNaN(o.matrixWorld.elements[12]) || Number.isNaN(o.matrixWorld.elements[13]))) nan = o.name || o.type;
    });
    if (Number.isNaN(camera.position.x + camera.position.y + camera.position.z)) nan = 'camera';
    this.info.render.calls = calls;
    if (nan) throw new Error('NaN transform on ' + nan);
  }
}
export { T as __real };
