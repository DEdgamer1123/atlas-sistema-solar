import * as THREE from 'three';

export class OrientationGizmo {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.inverse = new THREE.Quaternion();
    this.axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(values => new THREE.Vector3(...values));
    this.sight = new THREE.Vector3(0, 0, -1);
  }

  update(camera, mode = 'ECL/J2000') {
    const context = this.context, width = this.canvas.width, height = this.canvas.height;
    context.clearRect(0, 0, width, height);
    context.font = '9px "Cascadia Code", monospace';
    context.textAlign = 'center'; context.textBaseline = 'middle';
    this.inverse.copy(camera.quaternion).invert();
    const origin = { x: 43, y: 43 };
    for (const [index, axis] of this.axes.entries()) {
      const vector = axis.clone().applyQuaternion(this.inverse);
      const x = origin.x + vector.x * 29, y = origin.y - vector.y * 29;
      context.strokeStyle = ['#c8958f', '#9fbd9c', '#8faecb'][index];
      context.fillStyle = context.strokeStyle;
      context.lineWidth = 1.2;
      context.beginPath(); context.moveTo(origin.x, origin.y); context.lineTo(x, y); context.stroke();
      context.fillText(['X', 'Y', 'Z'][index], x + vector.x * 8, y - vector.y * 8);
    }
    const sight = this.sight.clone().applyQuaternion(this.inverse);
    context.strokeStyle = '#8b9aa4';
    context.setLineDash([2, 3]);
    context.beginPath(); context.moveTo(origin.x, origin.y); context.lineTo(origin.x + sight.x * 29, origin.y - sight.y * 29); context.stroke();
    context.setLineDash([]);
    context.fillStyle = '#93a2ac'; context.textAlign = 'left';
    context.fillText(mode === 'GAL' ? 'GAL' : 'ECL/J2000', 6, height - 8);
  }
}
