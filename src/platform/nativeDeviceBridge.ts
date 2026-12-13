import { registerPlugin } from '@capacitor/core';
import { isNativeAndroidPlaybackAvailable } from './nativePlaybackBridge';

export interface NativeAudioOutputDevice {
  id: number;
  name: string;
  type: string;
  usb: boolean;
  bluetooth: boolean;
  connected: boolean;
}

export interface NativeDeviceSnapshot {
  permissionGranted: boolean;
  bluetoothEnabled: boolean;
  devices: NativeAudioOutputDevice[];
  activeRoute: NativeAudioOutputDevice[];
  message?: string;
}

interface NativeDevicePlugin {
  getDevices(): Promise<NativeDeviceSnapshot>;
  requestBluetoothPermission(): Promise<{ granted: boolean }>;
  addListener(
    eventName: string,
    listener: (event: unknown) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const nativeDevices = registerPlugin<NativeDevicePlugin>('VeloraDevices');

export function isNativeAndroidDevicesAvailable(): boolean {
  return isNativeAndroidPlaybackAvailable();
}

export async function nativeGetAudioDevices(): Promise<NativeDeviceSnapshot> {
  if (!isNativeAndroidDevicesAvailable()) {
    return {
      permissionGranted: false,
      bluetoothEnabled: false,
      devices: [],
      activeRoute: [],
      message: 'Device discovery is available only in the Android app.',
    };
  }
  return nativeDevices.getDevices();
}

export async function nativeRequestBluetoothPermission(): Promise<boolean> {
  if (!isNativeAndroidDevicesAvailable()) return false;
  return (await nativeDevices.requestBluetoothPermission()).granted;
}
