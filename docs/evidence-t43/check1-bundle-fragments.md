# templerun/old/bundle.js 关键片段（压缩/混淆代码本体摘录）

文件：templerun/old/bundle.js，9,532,809 字节，119,909 行，webpack 压缩混淆产物（原版 Temple Run 2 参考下载，见 templerun/old/README.md）。

## 文件头（webpack 运行时特征）

```js
/*! For license information please see bundle.js.LICENSE.txt */ ! function(e) {
    function t(t) {
        for (var n, r, o = t[0], a = t[1], s = 0, l = []; s < o.length; s++) r = o[s], Object.prototype.hasOwnProperty.call(i, r) && i[r] && l.push(i[r][0]), i[r] = 0;
        for (n in a) Object.prot
```

## old/bundle.js:64204 / 64209 / 64212 — AssetInfo axisScaling=(-1,1,-1) 镜像

```js
                this.meshes = [], this.nodes = [], this.fillMeshes = [], this.skeletons = [], this.animationGroups = [], this.particleSystems = [], this.collisionMeshes = [], this.shadowMeshes = [], this.axisScaling = new r.Vector3(-1, 1, -1), this.partOfPack = !1, this.id = e, this.name = t
                return t.rootNodes[0].name = this.name, e.rootMesh = t.rootNodes[0], e.animationGroups = t.animationGroups, e.skeletons = t.skeletons, e.axisScaling = this.axisScaling.clone(), e.partOfPack = this.partOfPack, e.rootMesh.getChildMeshes(!1, e => e instanceof r.AbstractMesh).forEach(t => {
                }), e.rootMesh.scaling = e.axisScaling.clone(), e
```

## old/bundle.js:65957-65967 — _attachPiece 接缝拼接（rotateAround 枢轴 + 0.01 epsilon）

```js
            _attachPiece(e, t, n, i = 0, c = o.ExtraPieceDefinition.default) {
                const l = this._createTrackPiece(t.ID, n);
                l.DistanceFromRoot = e.DistanceFromRoot + e.getEstimatedLength(i), e.setNextTrackPiece(i, l), c.OverrideCoinPlacement && (l.CurrCoinPlacement = c.CoinPlacement), c.OverrideCanSpawnPowerup && (l.CurrCanSpawnPowerup = !!c.CanSpawnPowerup);
                const h = e.lastPointFromPath(i),
                    d = e.WorldRotationY + e.getSourceLastRotY(i),
                    p = r.Vector3.TransformCoordinates(h, r.Matrix.RotationAxis(r.Axis.Y, e.WorldRotationY * Math.PI / 180)),
                    f = e.assetInfo.rootMesh.position.add(p),
                    m = f.subtract(e.assetInfo.rootMesh.position).normalize();
                f.subtractInPlace(m.multiplyByFloats(.01, 0, .01)), l.assetInfo.rootMesh.position.addInPlace(f), l.assetInfo.rootMesh.rotateAround(f, r.Axis.Y, d * Math.PI / 180), l.WorldRotationY += d;
                const g = l.WorldRotationY;
                l.WorldRotationY = g > 360 ? g - 360 : g, l.updateStats(e), a.GameController.instance.tutorial.isEnabled && (l.tutorialMilestoneIndex = a.GameController.instance.tutorial.currentMilestoneIndex), s.TrackHelper.createWorldSpline(l, f, d, this._scene);
```

## old/bundle.js:65278-65290 — 每块道路路径 JSON（SourcePath/EstimatedPathLength/SourceLastYRot）

```js
        e.exports = JSON.parse('{"bridge_a":{"DeathType":12,"DeathShakeCamera":0,"Paths":[{"SourcePath":[{"x":0,"y":3.6379787e-14,"z":2.842171e-14},{"x":-3.9234317e-7,"y":0.15999925,"z":-6.400001},{"x":9.193606e-7,"y":-0.16000101,"z":-8.320001},{"x":8.076157e-7,"y":-0.64000136,"z":-10.880001},{"x":6.959441e-7,"y":-0.9600017,"z":-13.4400015},{"x":5.84062e-7,"y":-1.040002,"z":-16.000002},{"x":4.7251046e-7,"y":-0.9600023,"z":-18.560001},{"x":3.605887e-7,"y":-0.64000255,"z":-21.12},{"x":2.4844172e-7
```
