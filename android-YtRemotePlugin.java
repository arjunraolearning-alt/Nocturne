package local.nocturne.player;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;

/* Nocturne as a remote for the YouTube app: it hands songs to YouTube,
   and controls the YouTube app's own player through Android's media controls.
   YouTube does all the playing, with the user's own account. */
@CapacitorPlugin(name = "YtRemote")
public class YtRemotePlugin extends Plugin {
    static final String YT = "com.google.android.youtube";
    static final String YTM = "com.google.android.apps.youtube.music";

    private boolean granted() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
    }

    private boolean installed(String p) {
        try { getContext().getPackageManager().getPackageInfo(p, 0); return true; } catch (Exception e) { return false; }
    }

    @PluginMethod
    public void isAccessGranted(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        r.put("youtubeInstalled", installed(YT));
        call.resolve(r);
    }

    @PluginMethod
    public void openAccessSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /* YouTube turns a list of video ids into a one-off playlist; this asks for
       its address so the YouTube app can open it as a normal playlist. */
    private String resolveList(String ids) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL("https://www.youtube.com/watch_videos?video_ids=" + ids).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(6000);
            c.setReadTimeout(6000);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) Nocturne");
            c.getResponseCode();
            String loc = c.getHeaderField("Location");
            c.disconnect();
            if (loc != null && loc.contains("list=")) {
                if (loc.startsWith("/")) loc = "https://www.youtube.com" + loc;
                return loc;
            }
        } catch (Exception ignored) {}
        return null;
    }

    private void open(String url, boolean returnAfter) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (installed(YT)) i.setPackage(YT);
        try {
            getContext().startActivity(i);
        } catch (Exception e) {
            i.setPackage(null);
            getContext().startActivity(i);
        }
        if (returnAfter) {
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                try {
                    Intent b = getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
                    if (b != null) {
                        b.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                        getContext().startActivity(b);
                    }
                } catch (Exception ignored) {}
            }, 3500);
        }
    }

    @PluginMethod
    public void playList(PluginCall call) {
        final boolean returnAfter = call.getBoolean("returnAfter", true);
        final List<String> l;
        try { l = call.getArray("ids", new JSArray()).toList(); } catch (Exception e) { call.reject("bad ids"); return; }
        if (l.isEmpty()) { call.reject("empty"); return; }
        if (l.size() == 1) {
            open("https://www.youtube.com/watch?v=" + l.get(0), returnAfter);
            JSObject r = new JSObject(); r.put("mode", "single"); call.resolve(r);
            return;
        }
        new Thread(() -> {
            String joined = String.join(",", l);
            String url = resolveList(joined);
            final String target = url != null ? url : "https://www.youtube.com/watch_videos?video_ids=" + joined;
            final boolean listOk = url != null;
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    open(target, returnAfter);
                    JSObject r = new JSObject(); r.put("mode", listOk ? "list" : "fallback"); call.resolve(r);
                } catch (Exception e) { call.reject(e.getMessage()); }
            });
        }).start();
    }

    private MediaController yt() {
        if (!granted()) return null;
        MediaSessionManager m = (MediaSessionManager) getContext().getSystemService(Context.MEDIA_SESSION_SERVICE);
        try {
            List<MediaController> list = m.getActiveSessions(new ComponentName(getContext(), NocListener.class));
            for (MediaController c : list) {
                String p = c.getPackageName();
                if (YT.equals(p) || YTM.equals(p)) return c;
            }
        } catch (SecurityException ignored) {}
        return null;
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        MediaController c = yt();
        if (c == null) { r.put("active", false); call.resolve(r); return; }
        r.put("active", true);
        r.put("pkg", c.getPackageName());
        MediaMetadata md = c.getMetadata();
        if (md != null) {
            r.put("title", md.getString(MediaMetadata.METADATA_KEY_TITLE));
            String a = md.getString(MediaMetadata.METADATA_KEY_ARTIST);
            if (a == null) a = md.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE);
            r.put("artist", a);
            r.put("duration", md.getLong(MediaMetadata.METADATA_KEY_DURATION));
        }
        PlaybackState ps = c.getPlaybackState();
        if (ps != null) {
            long pos = ps.getPosition();
            int st = ps.getState();
            if (st == PlaybackState.STATE_PLAYING) {
                long dt = SystemClock.elapsedRealtime() - ps.getLastPositionUpdateTime();
                pos += (long) (dt * ps.getPlaybackSpeed());
            }
            r.put("position", pos);
            r.put("state", st);
            r.put("playing", st == PlaybackState.STATE_PLAYING || st == PlaybackState.STATE_BUFFERING);
        }
        call.resolve(r);
    }

    @PluginMethod
    public void control(PluginCall call) {
        MediaController c = yt();
        if (c == null) { call.reject("YouTube is not playing"); return; }
        MediaController.TransportControls t = c.getTransportControls();
        String a = call.getString("action", "");
        switch (a) {
            case "play": t.play(); break;
            case "pause": t.pause(); break;
            case "next": t.skipToNext(); break;
            case "prev": t.skipToPrevious(); break;
            case "seek": t.seekTo(call.getDouble("pos", 0.0).longValue()); break;
            default: call.reject("unknown action"); return;
        }
        call.resolve();
    }
}
