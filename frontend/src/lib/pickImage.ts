import * as ImagePicker from 'expo-image-picker';
import { notify } from './confirm';

export interface PickedImage {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  width: number;
  height: number;
}

/** Opens the photo library (or camera) and returns the chosen picture, or null. */
export async function pickImage(opts: { camera?: boolean; square?: boolean } = {}): Promise<PickedImage | null> {
  const permission = opts.camera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    notify('Permission needed', opts.camera ? 'Allow Prism to use your camera.' : 'Allow Prism to access your photos.');
    return null;
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.8,
    allowsEditing: !!opts.square,
    aspect: opts.square ? [1, 1] : undefined,
  };
  const result = opts.camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const a = result.assets[0];
  return { uri: a.uri, mimeType: a.mimeType, fileName: a.fileName, width: a.width, height: a.height };
}
