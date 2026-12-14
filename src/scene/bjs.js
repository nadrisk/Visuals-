// Every Babylon.js piece the app uses, imported from its own file instead of the whole library.
// This keeps the download small. If a feature stops working after an upgrade, the missing piece
// is usually a scene component below.
export { Engine } from '@babylonjs/core/Engines/engine.js';
export { Scene } from '@babylonjs/core/scene.js';
export { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
export { Vector2, Vector3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector.js';
export { Plane } from '@babylonjs/core/Maths/math.plane.js';
export { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
export { Mesh } from '@babylonjs/core/Meshes/mesh.js';
export { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
export { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
export { VertexBuffer } from '@babylonjs/core/Meshes/buffer.js';
export { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
export { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
export { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
export { ColorCurves } from '@babylonjs/core/Materials/colorCurves.js';
export { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
export { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
export { EquiRectangularCubeTexture } from '@babylonjs/core/Materials/Textures/equiRectangularCubeTexture.js';
export { MirrorTexture } from '@babylonjs/core/Materials/Textures/mirrorTexture.js';
export { Layer } from '@babylonjs/core/Layers/layer.js';
export { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
export { SpotLight } from '@babylonjs/core/Lights/spotLight.js';
export { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
export { PointLight } from '@babylonjs/core/Lights/pointLight.js';
export { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
export { ShadowDepthWrapper } from '@babylonjs/core/Materials/shadowDepthWrapper.js';
export { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js';
export { PostProcess } from '@babylonjs/core/PostProcesses/postProcess.js';
export { PassPostProcess } from '@babylonjs/core/PostProcesses/passPostProcess.js';
export { ProceduralTexture } from '@babylonjs/core/Materials/Textures/Procedurals/proceduralTexture.js';
export { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
export { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
export { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
export { RegisterClass } from '@babylonjs/core/Misc/typeStore.js';
export { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline.js';
export { FilesInputStore } from '@babylonjs/core/Misc/filesInputStore.js';
export { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader.js';

// scene components (register themselves)
import '@babylonjs/core/Layers/layerSceneComponent.js';
import '@babylonjs/core/Materials/Textures/Procedurals/proceduralTextureSceneComponent.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import '@babylonjs/core/Rendering/outlineRenderer.js';
import '@babylonjs/core/Meshes/instancedMesh.js';
import '@babylonjs/core/Rendering/prePassRendererSceneComponent.js';
import '@babylonjs/core/Rendering/geometryBufferRendererSceneComponent.js';
import '@babylonjs/core/Rendering/depthRendererSceneComponent.js';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent.js';
import '@babylonjs/core/Materials/Textures/Loaders/envTextureLoader.js';
import '@babylonjs/core/Culling/ray.js'; // scene.pick: tap to select, tap to place spots
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture.js';
import '@babylonjs/core/Engines/Extensions/engine.renderTarget.js';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetCube.js';
import '@babylonjs/core/Engines/Extensions/engine.cubeTexture.js';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture.js';
import '@babylonjs/core/Engines/Extensions/engine.multiRender.js';
import '@babylonjs/core/Engines/Extensions/engine.prefilteredCubeTexture.js';
