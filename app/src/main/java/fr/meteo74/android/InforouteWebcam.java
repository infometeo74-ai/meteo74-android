package fr.meteo74.android;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Resolve a public Inforoute camera ID to its latest still. Only metadata is cached. */
final class InforouteWebcam {
    private static final String API = "/mod_turbolead/mod/inforoute/";
    private static final Pattern PATH = Pattern.compile("/live/inforoute/(74|39)/([1-9][0-9]{0,5})\\.jpg");
    private static final Pattern DIRECTORY = Pattern.compile("/webcam//?([a-zA-Z0-9_-]{1,80})/");
    private static final Pattern JPEG = Pattern.compile("(?:Snapshot_SM_[0-9]{1,8}_[0-9]{8}_[0-9]{6}[A-Za-z]?|[0-9]{10,13}|[0-9]{8}_[0-9]{6})\\.jpg");
    private static final Directory HAUTE_SAVOIE = new Directory("https://www.inforoute74.fr");
    private static final Directory JURA = new Directory("https://www.inforoute39.fr");

    private InforouteWebcam() {}

    static final class Snapshot {
        final byte[] bytes;
        final String lastModified;
        Snapshot(byte[] bytes, String lastModified) {
            this.bytes = bytes;
            this.lastModified = lastModified;
        }
    }

    private static final class Camera {
        final String folder, media;
        Camera(String folder, String media) {
            this.folder = folder;
            this.media = media;
        }
    }

    private static final class Directory {
        final String origin;
        private Map<Integer, Camera> cameras = new HashMap<>();
        private long updated, retryAfter;
        Directory(String origin) { this.origin = origin; }

        // Share one layer request across concurrent gallery tiles in each department.
        synchronized Camera find(int id) throws IOException {
            long now = System.nanoTime();
            if ((cameras.isEmpty() || now - updated >= TimeUnit.HOURS.toNanos(6))
                    && (retryAfter == 0 || now - retryAfter >= 0)) {
                retryAfter = now + TimeUnit.SECONDS.toNanos(30);
                try {
                    JSONObject layer = json(origin + API + "index.php?action=367&layer=layer-webcam", null);
                    JSONArray features = layer.getJSONArray("features");
                    Map<Integer, Camera> next = new HashMap<>();
                    for (int i = 0; i < features.length(); i++) {
                        JSONObject feature = features.optJSONObject(i);
                        JSONObject p = feature == null ? null : feature.optJSONObject("properties");
                        if (p == null || p.optInt("actif") != 1 || !"_WEBCAM".equals(p.optString("type"))
                                || !"local".equals(p.optString("config")) || !"IMAGE".equals(p.optString("type_media"))
                                || !(origin + API + "webcam.php").equals(p.optString("url_script"))) continue;
                        String key = p.optString("id_webcam");
                        String media = p.optString("url_dossier");
                        if (!key.matches("[1-9][0-9]{0,5}") || !media.startsWith(origin + "/")) continue;
                        Matcher dir = DIRECTORY.matcher(media.substring(origin.length()));
                        if (!dir.matches()) continue;
                        // This opaque form field comes from the same public layer. It is
                        // never a URL, a local file, or a value supplied by the WebView.
                        String folder = p.optString("path_dossier");
                        if (folder.length() > 400 || !folder.matches("(?:/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+/webcam//?"
                                + Pattern.quote(dir.group(1)) + "/?")) continue;
                        next.put(Integer.parseInt(key), new Camera(folder, media));
                    }
                    if (next.isEmpty()) throw new IOException("Catalogue Inforoute vide");
                    cameras = next;
                    updated = now;
                } catch (IOException | JSONException e) {
                    if (cameras.isEmpty() || now - updated >= TimeUnit.DAYS.toNanos(1))
                        throw new IOException("Catalogue Inforoute indisponible", e);
                }
            }
            Camera camera = cameras.get(id);
            if (camera == null || now - updated >= TimeUnit.DAYS.toNanos(1))
                throw new IOException("Caméra Inforoute indisponible");
            return camera;
        }
    }

    static Snapshot snapshot(String path) throws IOException {
        Matcher route = PATH.matcher(path);
        if (!route.matches()) throw new IOException("Chemin de webcam invalide");
        Directory directory = route.group(1).equals("74") ? HAUTE_SAVOIE : JURA;
        int id = Integer.parseInt(route.group(2));
        Camera camera = directory.find(id);
        String form = "type=local&dossier=" + URLEncoder.encode(camera.folder, "UTF-8") + "&id=" + id + "&type_media=IMAGE";
        String name = json(directory.origin + API + "webcam.php", form).optString("filename");
        if (!JPEG.matcher(name).matches()) throw new IOException("Photo Inforoute indisponible");
        return request(camera.media + name, null, 4000000, true);
    }

    private static JSONObject json(String address, String form) throws IOException {
        Snapshot response = request(address, form, form == null ? 262144 : 16384, false);
        try {
            return new JSONObject(new String(response.bytes, StandardCharsets.UTF_8));
        } catch (JSONException e) {
            throw new IOException("Réponse Inforoute invalide", e);
        }
    }

    private static Snapshot request(String address, String form, int limit, boolean jpeg) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        c.setConnectTimeout(3500);
        c.setReadTimeout(6500);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        try {
            if (form != null) {
                byte[] body = form.getBytes(StandardCharsets.US_ASCII);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                c.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = c.getOutputStream()) { out.write(body); }
            }
            if (c.getResponseCode() != 200 || c.getContentLength() > limit)
                throw new IOException("Ressource Inforoute indisponible");
            String mime = c.getContentType();
            if (jpeg && (mime == null || !"image/jpeg".equalsIgnoreCase(mime.split(";", 2)[0].trim())))
                throw new IOException("Format de webcam invalide");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            long start = System.nanoTime();
            try (InputStream input = c.getInputStream()) {
                byte[] block = new byte[8192];
                int n;
                while ((n = input.read(block)) != -1) {
                    if (System.nanoTime() - start > TimeUnit.SECONDS.toNanos(7))
                        throw new IOException("Réception Inforoute trop lente");
                    if (out.size() + n > limit) throw new IOException("Ressource trop volumineuse");
                    out.write(block, 0, n);
                }
            }
            byte[] data = out.toByteArray();
            int len = data.length;
            if (jpeg && (len < 4 || data[0] != -1 || data[1] != (byte)0xd8
                    || data[len-2] != -1 || data[len-1] != (byte)0xd9))
                throw new IOException("JPEG incomplet");
            return new Snapshot(data, c.getLastModified() > 0 ? c.getHeaderField("Last-Modified") : null);
        } finally {
            c.disconnect();
        }
    }
}
