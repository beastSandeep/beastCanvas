export { AudioTrack } from "./AudioTrack";
export { encodeGIF, exportGIFBlob, type GIFEncodeFrame, type GIFExportOptions } from "./GIFExporter";
export {
  createStudio,
  type StudioAudioConfig,
  type StudioAudioInput,
  type StudioHandle,
  type StudioOptions,
  type StudioSceneEntry,
  type StudioSceneInput,
} from "./Studio";
export {
  createDefaultMeta,
  downloadMetaFile,
  importMetaFile,
  loadMetaFromStorage,
  saveMetaToStorage,
  type SceneMetaData,
  type StudioMetaData,
} from "./meta";
export {
  exportFramesSequence,
  exportVideoWebCodecs,
  isFileSystemAccessSupported,
  isWebCodecsSupported,
  pickExportDirectory,
  saveBlobToDirectory,
  type AudioMixSource,
  type FrameSequenceExportOptions,
  type VideoExportOptions,
  type WebCodecType,
} from "./VideoExporter";
