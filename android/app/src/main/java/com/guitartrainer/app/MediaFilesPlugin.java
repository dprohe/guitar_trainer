package com.guitartrainer.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.List;

/**
 * Lets the app link to audio and tab files without copying them, and keeps access after a restart. Files from the
 * computer are the exception: they are stored in the app's own folder.
 */
@CapacitorPlugin(name = "MediaFiles")
public class MediaFilesPlugin extends Plugin {

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        // Android has no type of its own for tabs. This leaves out photos and videos; the rest is sorted out by name.
        boolean audioOnly = Boolean.TRUE.equals(call.getBoolean("audioOnly", false));
        String[] types = audioOnly ? new String[] { "audio/*", "application/ogg" } : new String[] { "audio/*", "application/*", "text/xml" };
        intent.putExtra(Intent.EXTRA_MIME_TYPES, types);
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, call.getBoolean("many", false));
        // Files that only exist online could not be played offline or jumped around in.
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        List<Uri> uris = new ArrayList<>();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
        }
        // Asking for names can be slow, and this runs on the thread that draws the screen.
        bridge.execute(() -> {
            JSArray files = new JSArray();
            for (Uri uri : uris) {
                JSObject file = new JSObject();
                file.put("path", uri.toString());
                file.put("name", nameOf(uri));
                files.put(file);
            }
            JSObject answer = new JSObject();
            answer.put("files", files);
            call.resolve(answer);
        });
    }

    /** Asks Android to remember that the app may read these files. Only called for files that are used. */
    @PluginMethod
    public void keep(PluginCall call) {
        String path = call.getString("path", "");
        try {
            resolver().takePersistableUriPermission(Uri.parse(path), Intent.FLAG_GRANT_READ_URI_PERMISSION);
            call.resolve();
        } catch (SecurityException e) {
            call.reject("Android did not allow lasting access to this file.", e);
        }
    }

    @PluginMethod
    public void exists(PluginCall call) {
        boolean exists = false;
        try (ParcelFileDescriptor file = resolver().openFileDescriptor(Uri.parse(call.getString("path", "")), "r")) {
            exists = file != null;
        } catch (Exception e) {
            // Moved, deleted, or no longer allowed: all of them mean choosing the file again.
            Logger.debug("Linked file cannot be opened: " + e.getMessage());
        }
        JSObject answer = new JSObject();
        answer.put("exists", exists);
        call.resolve(answer);
    }

    @PluginMethod
    public void size(PluginCall call) {
        JSObject answer = new JSObject();
        try (ParcelFileDescriptor file = resolver().openFileDescriptor(Uri.parse(call.getString("path", "")), "r")) {
            if (file != null && file.getStatSize() >= 0) answer.put("size", file.getStatSize());
        } catch (Exception e) {
            Logger.debug("Linked file cannot be opened: " + e.getMessage());
        }
        call.resolve(answer);
    }

    @PluginMethod
    public void read(PluginCall call) {
        ByteBuffer data = ByteBuffer.allocate(call.getInt("length", 0));
        try (
            ParcelFileDescriptor file = resolver().openFileDescriptor(Uri.parse(call.getString("path", "")), "r");
            FileInputStream in = new FileInputStream(file.getFileDescriptor())
        ) {
            FileChannel channel = in.getChannel().position(numberIn(call, "from"));
            while (data.hasRemaining() && channel.read(data) >= 0);
        } catch (Exception e) {
            call.reject("This file cannot be read.", e);
            return;
        }
        JSObject answer = new JSObject();
        answer.put("data", Base64.encodeToString(data.array(), 0, data.position(), Base64.NO_WRAP));
        call.resolve(answer);
    }

    /** Collects the pieces of a file from the computer. Android clears the cache by itself if a copy is never finished. */
    @PluginMethod
    public void write(PluginCall call) {
        String id = call.getString("id", "");
        String name = call.getString("name", "");
        String extension = name.substring(name.lastIndexOf('.') + 1);
        if (!id.matches("[\\w-]+") || !extension.matches("\\w+")) {
            call.reject("Unexpected file");
            return;
        }
        long from = numberIn(call, "from");
        long size = numberIn(call, "size");
        File part = new File(getContext().getCacheDir(), id + ".part");
        JSObject answer = new JSObject();
        try {
            if (from > 0 && part.length() != from) throw new IOException("A piece is missing");
            try (FileOutputStream out = new FileOutputStream(part, from > 0)) {
                out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            }
            if (part.length() >= size) {
                File file = new File(copies(), id + "." + extension);
                if (part.length() > size || !(copies().isDirectory() || copies().mkdirs()) || !part.renameTo(file)) {
                    throw new IOException("The file could not be put in place");
                }
                answer.put("path", Uri.fromFile(file).toString());
            }
        } catch (IOException | RuntimeException e) {
            part.delete();
            call.reject("The file could not be saved. Is there enough space on this phone?", e);
            return;
        }
        call.resolve(answer);
    }

    /** Only deletes files that came from the computer. */
    @PluginMethod
    public void discard(PluginCall call) {
        String path = Uri.parse(call.getString("path", "")).getPath();
        File file = new File(path == null ? "" : path);
        if (copies().equals(file.getParentFile())) file.delete();
        call.resolve();
    }

    private File copies() {
        return new File(getContext().getFilesDir(), "songs");
    }

    /** Whole numbers may arrive as either kind, depending on their size. */
    private static long numberIn(PluginCall call, String name) {
        return ((Number) call.getData().opt(name)).longValue();
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private String nameOf(Uri uri) {
        try (Cursor row = resolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (row != null && row.moveToFirst() && !row.isNull(0)) return row.getString(0);
        } catch (RuntimeException e) {
            Logger.warn("No name for a chosen file: " + e.getMessage());
        }
        String last = uri.getLastPathSegment();
        return last == null ? "" : last;
    }
}
