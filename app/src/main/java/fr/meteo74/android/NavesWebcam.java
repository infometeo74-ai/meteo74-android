package fr.meteo74.android;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** The Tovet camera sends multipart MJPEG. Close after one frame, even in the gallery. */
final class NavesWebcam {
    private NavesWebcam() {}

    static byte[] snapshot() throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL("https://camnaves.ccva-savoie.com/").openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(5000);
        c.setReadTimeout(7000);
        c.setUseCaches(false);
        try {
            if (c.getResponseCode() != 200) throw new IOException("Webcam indisponible");
            try (InputStream input = new BufferedInputStream(c.getInputStream())) {
                return firstFrame(input);
            }
        } finally {
            c.disconnect();
        }
    }

    static byte[] firstFrame(InputStream input) throws IOException {
        byte[] header = new byte[4096];
        int n = 0;
        while (true) {
            int b = input.read();
            if (b < 0 || n == header.length) throw new IOException("En-tête MJPEG invalide");
            header[n++] = (byte)b;
            if (n >= 4 && header[n-4]==13 && header[n-3]==10 && header[n-2]==13 && b==10) break;
        }
        String text = new String(header,0,n,StandardCharsets.US_ASCII).toLowerCase(Locale.ROOT);
        int size = 0;
        for (String line : text.split("\r\n")) {
            if (!line.startsWith("content-length:")) continue;
            try { size = Integer.parseInt(line.substring(15).trim()); }
            catch (NumberFormatException e) { throw new IOException(e); }
        }
        if (!text.contains("image/jpeg") || size < 4 || size > 6000000) throw new IOException("Image invalide");
        byte[] data = new byte[size];
        int offset = 0;
        while (offset < size) {
            int count = input.read(data, offset, size-offset);
            if (count < 1) throw new IOException("Image incomplète");
            offset += count;
        }
        if (data[0]!=-1 || data[1]!=(byte)0xd8 || data[size-2]!=-1 || data[size-1]!=(byte)0xd9)
            throw new IOException("JPEG invalide");
        return data;
    }
}
