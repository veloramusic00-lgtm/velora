package music.velora.android;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

@CapacitorPlugin(
        name = "VeloraDevices",
        permissions = {
                @Permission(strings = {
                        Manifest.permission.BLUETOOTH_CONNECT,
                        Manifest.permission.BLUETOOTH_SCAN
                }, alias = "bluetooth")
        }
)
public class VeloraDevicePlugin extends Plugin {
    @PluginMethod
    public void getDevices(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                (getPermissionState("bluetooth") != PermissionState.GRANTED)) {
            JSObject unavailable = new JSObject();
            unavailable.put("permissionGranted", false);
            unavailable.put("bluetoothEnabled", false);
            unavailable.put("devices", new JSArray());
            unavailable.put("activeRoute", new JSArray());
            unavailable.put("message",
                    "Bluetooth permission is optional and will be requested only when device discovery is opened.");
            call.resolve(unavailable);
            return;
        }

        AudioManager audioManager =
                (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        JSArray devices = new JSArray();
        if (audioManager != null) {
            for (AudioDeviceInfo device : audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                JSObject item = new JSObject();
                item.put("id", device.getId());
                item.put("name", device.getProductName() == null
                        ? deviceTypeName(device.getType()) : device.getProductName().toString());
                item.put("type", deviceTypeName(device.getType()));
                item.put("usb", device.getType() == AudioDeviceInfo.TYPE_USB_DEVICE ||
                        device.getType() == AudioDeviceInfo.TYPE_USB_HEADSET);
                item.put("bluetooth", device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                        device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                        (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                                device.getType() == AudioDeviceInfo.TYPE_BLE_HEADSET));
                item.put("connected", true);
                devices.put(item);
            }
        }

        BluetoothManager bluetoothManager =
                (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter bluetoothAdapter =
                bluetoothManager == null ? null : bluetoothManager.getAdapter();

        JSObject result = new JSObject();
        result.put("permissionGranted", true);
        result.put("bluetoothEnabled",
                bluetoothAdapter != null && bluetoothAdapter.isEnabled());
        result.put("devices", devices);
        result.put("activeRoute", new JSArray());
        call.resolve(result);
    }

    @PluginMethod
    public void requestBluetoothPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            call.resolve(new JSObject().put("granted", true));
            return;
        }
        requestPermissionForAlias("bluetooth", call, "bluetoothPermissionCallback");
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void bluetoothPermissionCallback(PluginCall call) {
        if (call == null) return;
        call.resolve(new JSObject().put(
                "granted",
                getPermissionState("bluetooth") == PermissionState.GRANTED
        ));
    }

    private String deviceTypeName(int type) {
        if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                        type == AudioDeviceInfo.TYPE_BLE_HEADSET)) return "Bluetooth audio";
        if (type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                type == AudioDeviceInfo.TYPE_LINE_ANALOG ||
                type == AudioDeviceInfo.TYPE_LINE_DIGITAL) return "Wired audio";
        if (type == AudioDeviceInfo.TYPE_USB_DEVICE ||
                type == AudioDeviceInfo.TYPE_USB_HEADSET) return "USB audio";
        if (type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) return "Phone speaker";
        if (type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) return "Phone earpiece";
        return "Audio output";
    }
}
