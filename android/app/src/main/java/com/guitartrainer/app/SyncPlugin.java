package com.guitartrainer.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;

/** Carries messages to the computer, which web pages may not do themselves, and saves files where the user wants them. */
@CapacitorPlugin(
    name = "Sync",
    permissions = @Permission(alias = SyncPlugin.NETWORK, strings = { Manifest.permission.ACCESS_LOCAL_NETWORK })
)
public class SyncPlugin extends Plugin {

    static final String NETWORK = "network";
    // The Windows app uses the same numbers.
    private static final int PORT = 41739;
    private static final int MAX_BYTES = 64 * 1024 * 1024;

    @PluginMethod
    public void send(PluginCall call) {
        // Older versions of Android let every app use the local network and do not know this permission.
        if (Build.VERSION.SDK_INT >= 37 && getPermissionState(NETWORK) != PermissionState.GRANTED) {
            requestPermissionForAlias(NETWORK, call, "allowed");
        } else {
            connect(call);
        }
    }

    @PermissionCallback
    private void allowed(PluginCall call) {
        if (getPermissionState(NETWORK) == PermissionState.GRANTED) {
            connect(call);
        } else {
            call.reject("Android needs your permission to reach the computer. Allow “Nearby devices” for Guitar Trainer in Android's settings.");
        }
    }

    private void connect(PluginCall call) {
        String address = call.getString("address", "");
        byte[] message = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
        // Waiting here would hold up everything else the app asks of Android.
        new Thread(() -> {
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(address, PORT), 6000);
                socket.setSoTimeout(120000);
                DataOutputStream out = new DataOutputStream(socket.getOutputStream());
                out.writeInt(message.length);
                out.write(message);
                out.flush();
                DataInputStream in = new DataInputStream(socket.getInputStream());
                int length = in.readInt();
                if (length < 0 || length > MAX_BYTES) throw new IOException("Unexpected answer");
                byte[] answer = new byte[length];
                in.readFully(answer);
                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(answer, Base64.NO_WRAP));
                call.resolve(result);
            } catch (IOException e) {
                call.reject("The computer could not be reached. Check that both are on the same Wi-Fi, that the code is right and still showing, and that Windows allows Guitar Trainer through its firewall.", e);
            }
        }).start();
    }

    /**
     * Asks where to save a file. The content must not be part of this call: Android stores the call while
     * the other screen is open, and closes the app if that is too much.
     */
    @PluginMethod
    public void choosePlace(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("type", "application/octet-stream"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", ""));
        startActivityForResult(call, intent, "placeChosen");
    }

    @ActivityCallback
    private void placeChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = result.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
        JSObject answer = new JSObject();
        if (uri != null) answer.put("place", uri.toString());
        call.resolve(answer);
    }

    @PluginMethod
    public void write(PluginCall call) {
        Uri uri = Uri.parse(call.getString("place", ""));
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
        } catch (IOException | RuntimeException e) {
            call.reject("The file could not be saved there.", e);
            return;
        }
        call.resolve();
    }
}
