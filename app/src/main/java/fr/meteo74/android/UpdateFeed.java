package fr.meteo74.android;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** One cancellable connection per caller. Background work reads metadata only. */
final class UpdateFeed {
    private volatile HttpURLConnection connection;
    private volatile boolean cancelled;

    JSONObject latest(String packageName) throws Exception {
        HttpURLConnection c=open("latest.json",0);
        try {
            if(c.getResponseCode()!=200)
                throw new IOException("Le service de mise à jour est momentanément indisponible.");
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            try(InputStream in=c.getInputStream()){
                byte[] buffer=new byte[4096];
                int n;
                while((n=in.read(buffer))!=-1) {
                    if(cancelled)throw new InterruptedIOException();
                    if(out.size()+n>65536)throw new IOException("Réponse du serveur trop longue.");
                    out.write(buffer,0,n);
                }
            }
            JSONObject release=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
            validate(release,packageName);
            return release;
        } finally {
            c.disconnect();
            connection=null;
        }
    }

    static void validate(JSONObject r,String packageName) throws Exception {
        String version=r.getString("versionName");
        long code=r.getLong("versionCode"),size=r.getLong("size");
        if(!packageName.equals(r.getString("packageName"))||code<1||code>Integer.MAX_VALUE
            ||size<10000||size>50_000_000||!r.getString("sha256").matches("[0-9a-f]{64}")
            ||!version.matches("[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}")
            ||!("Meteo74-"+version+".apk").equals(r.getString("file")))
            throw new IOException("La description de cette mise à jour est invalide.");
    }

    HttpURLConnection open(String file,long offset) throws IOException {
        URL url=new URL(UpdateConfig.BASE_URL+"/"+file);
        HttpURLConnection c=(HttpURLConnection)url.openConnection();
        connection=c;
        if(cancelled){c.disconnect();throw new InterruptedIOException();}
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setRequestProperty("Authorization","Bearer "+UpdateConfig.ANON_KEY);
        c.setRequestProperty("apikey",UpdateConfig.ANON_KEY);
        c.setRequestProperty("Accept-Encoding","identity");
        if(offset>0)c.setRequestProperty("Range","bytes="+offset+"-");
        return c;
    }

    void reset(){cancelled=false;}
    boolean cancelled(){return cancelled;}
    void cancel(){
        cancelled=true;
        HttpURLConnection c=connection;
        if(c!=null)c.disconnect();
    }
}
