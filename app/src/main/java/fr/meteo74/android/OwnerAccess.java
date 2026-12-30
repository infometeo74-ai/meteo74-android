package fr.meteo74.android;

import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.hardware.fingerprint.FingerprintManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** The WebView receives aggregates, never the saved pairing secret or decrypted PIN. */
final class OwnerAccess {
    private static final String STORE="AndroidKeyStore", PAIR="meteo74.owner.pair", BIO="meteo74.owner.bio";
    private final MainActivity activity;
    private final WebView web;
    private final String page;
    private final SharedPreferences prefs;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile Operation current;

    OwnerAccess(MainActivity host,WebView view,String origin){
        activity=host;
        web=view;
        page=origin+"/assets/web/index.html";
        prefs=host.getSharedPreferences("private_owner",Context.MODE_PRIVATE);
        WebViewCompat.addWebMessageListener(web,"Meteo74Owner",Collections.singleton(origin),
            (sender,msg,source,mainFrame,reply)->{
                String from=source.toString();
                if(!mainFrame||sender!=web||!(origin.equals(from)||(origin+"/").equals(from))||!visible()
                    ||msg.getType()!=WebMessageCompat.TYPE_STRING)return;
                String raw=msg.getData();
                if(raw==null||raw.length()>384)return;
                try {
                    JSONObject body=new JSONObject(raw);
                    if(!(body.opt("id") instanceof Integer)||body.getInt("id")<1)return;
                    String action=body.getString("action");
                    cancel();
                    if("cancel".equals(action))return;
                    Operation op=new Operation(body.getInt("id"),reply);
                    current=op;
                    worker.execute(()->op.start(action,body));
                } catch(Exception ignored) { /* A malformed message cannot request a report. */ }
            });
    }
    private boolean visible(){return activity.ownerVisible()&&page.equals(web.getUrl());}
    void cancel(){
        Operation op=current;
        current=null;
        if(op==null)return;
        if(op.signal!=null)op.signal.cancel();
        HttpsURLConnection c=op.connection;
        if(c!=null)new Thread(c::disconnect,"owner-cancel").start();
    }
    void close(){cancel();worker.shutdownNow();}

    private static KeyStore keys() throws Exception {
        KeyStore ks=KeyStore.getInstance(STORE);
        ks.load(null);
        return ks;
    }
    private static SecretKey makeKey(String alias) throws Exception {
        KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,STORE);
        KeyGenParameterSpec.Builder b=new KeyGenParameterSpec.Builder(alias,
                KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true);
        if(BIO.equals(alias)){
            b.setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true);
            if(Build.VERSION.SDK_INT>=30)b.setUserAuthenticationParameters(0,KeyProperties.AUTH_BIOMETRIC_STRONG);
            else b.setUserAuthenticationValidityDurationSeconds(-1);
        }
        g.init(b.build());
        return g.generateKey();
    }
    private Cipher cipher(String alias,boolean encrypt) throws Exception {
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        if(encrypt)c.init(Cipher.ENCRYPT_MODE,makeKey(alias));
        else{
            String iv=prefs.getString(alias+".iv","");
            SecretKey key=(SecretKey)keys().getKey(alias,null);
            c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,Base64.decode(iv,Base64.NO_WRAP)));
        }
        return c;
    }
    private void save(String alias,Cipher c,String value) throws Exception {
        byte[] plain=value.getBytes(StandardCharsets.UTF_8);
        try{
            String iv=Base64.encodeToString(c.getIV(),Base64.NO_WRAP);
            String data=Base64.encodeToString(c.doFinal(plain),Base64.NO_WRAP);
            if(!prefs.edit().putString(alias+".iv",iv).putString(alias,data).commit())throw new IOException();
        }finally{Arrays.fill(plain,(byte)0);}
    }
    private String read(String alias,Cipher c) throws Exception {
        byte[] plain=c.doFinal(Base64.decode(prefs.getString(alias,""),Base64.NO_WRAP));
        try{return new String(plain,StandardCharsets.UTF_8);}
        finally{Arrays.fill(plain,(byte)0);}
    }
    private void discard(String alias) throws Exception {
        boolean done=prefs.edit().remove(alias).remove(alias+".iv").commit();
        keys().deleteEntry(alias);
        if(!done)throw new IOException();
    }
    private boolean available(){
        if(Build.VERSION.SDK_INT<28)return false;
        try{return Prompt.available(activity);}catch(RuntimeException ignored){return false;}
    }

    private final class Operation {
        final int id;
        final JavaScriptReplyProxy reply;
        volatile HttpsURLConnection connection;
        CancellationSignal signal; // main thread only
        Operation(int id,JavaScriptReplyProxy reply){this.id=id;this.reply=reply;}
        void start(String action,JSONObject body){
            if(current!=this)return;
            try{
                switch(action){
                    case "state":finish("ok",null);return;
                    case "forget":
                        try{discard(BIO);}finally{discard(PAIR);}
                        finish("ok",null);return;
                    case "pin":{
                        if(!(body.opt("pin") instanceof String)||!(body.opt("code") instanceof String)){
                            finish("refused",null);return;
                        }
                        String code=body.getString("code");
                        if(prefs.contains(PAIR)!=code.isEmpty()){
                            finish("refused",null);return;
                        }
                        verify(code,body.getString("pin"),Boolean.TRUE.equals(body.opt("enable")));
                        return;
                    }
                    case "bio":
                        if(!prefs.contains(PAIR)||!prefs.contains(BIO)){finish("unavailable",null);return;}
                        authenticate(null,null);return;
                    default:finish("error",null);
                }
            }catch(Exception ignored){finish("error",null);}
        }

        // Both login methods must obtain a fresh server decision. No cached report.
        void verify(String activation,String pin,boolean enable) throws Exception {
            if(current!=this)return;
            String code;
            try{code=activation.isEmpty()?read(PAIR,cipher(PAIR,false)):activation;}
            catch(Exception ignored){
                // If the keystore was reset, return to the pairing screen.
                // Neither a PIN nor an old biometric can recover an absent key.
                try{discard(BIO);}finally{discard(PAIR);}
                finish("error",null);return;
            }
            if(!code.matches("[A-Za-z0-9_-]{32}")||!pin.matches("[0-9]{6}")){
                finish("refused",null);return;
            }
            URL url=new URL(new URL(UpdateConfig.BASE_URL),"meteo74-audience");
            HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
            connection=c;
            JSONObject report;
            try{
                if(current!=this)return;
                c.setConnectTimeout(12000);
                c.setReadTimeout(20000);
                c.setInstanceFollowRedirects(false);
                c.setUseCaches(false);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Authorization","Bearer "+UpdateConfig.ANON_KEY);
                c.setRequestProperty("apikey",UpdateConfig.ANON_KEY);
                c.setRequestProperty("Content-Type","application/json");
                byte[] raw=new JSONObject().put("action","owner").put("code",code)
                    .put("pin",pin).toString().getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(raw.length);
                try(OutputStream out=c.getOutputStream()){
                    if(current!=this)return;
                    out.write(raw);
                }finally{Arrays.fill(raw,(byte)0);}
                int status=c.getResponseCode();
                if(status!=200){
                    finish(status==403?"refused":status==429?"limited":"error",null);return;
                }
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                try(InputStream in=c.getInputStream()){
                    byte[] b=new byte[2048];
                    for(int n;(n=in.read(b))!=-1;){
                        if(current!=this)return;
                        if(bytes.size()+n>65536)throw new IOException();
                        bytes.write(b,0,n);
                    }
                }
                report=new JSONObject(bytes.toString("UTF-8"));
                if(report.getJSONArray("days").length()!=30||report.optJSONArray("versions")==null
                    ||report.has("code")||report.has("pin"))throw new IOException();
            }finally{connection=null;c.disconnect();}
            if(current!=this)return;
            if(!activation.isEmpty())save(PAIR,cipher(PAIR,true),code);
            if(enable&&!prefs.contains(BIO)&&available())authenticate(pin,report);
            else finish("ok",report);
        }

        // Enrollment requires both a valid server login and an actual strong
        // biometric operation. Cancelling enrollment leaves the PIN login valid.
        void authenticate(String pin,JSONObject report){
            if(current!=this)return;
            if(!available()){failedBio(report,"unavailable");return;}
            Cipher c;
            try{c=cipher(BIO,report!=null);}
            catch(Exception ignored){
                try{discard(BIO);}catch(Exception failed){}
                failedBio(report,"unavailable");return;
            }
            activity.runOnUiThread(()->{
                if(current!=this||!visible())return;
                signal=new CancellationSignal();
                try{
                    Prompt.ask(activity,signal,c,report!=null,(authenticated,status)->{
                        if(current!=this||signal==null||!visible())return;
                        signal=null;
                        worker.execute(()->{
                            if(current!=this)return;
                            if(authenticated==null){failedBio(report,status);return;}
                            String unlocked;
                            try{
                                if(report!=null){
                                    save(BIO,authenticated,pin);
                                    finish("ok",report);return;
                                }
                                unlocked=read(BIO,authenticated);
                            }catch(Exception ignored){
                                try{discard(BIO);}catch(Exception failed){}
                                failedBio(report,"unavailable");return;
                            }
                            try{verify("",unlocked,false);}
                            catch(Exception ignored){finish("error",null);}
                        });
                    });
                }catch(RuntimeException ignored){
                    signal=null;
                    worker.execute(()->failedBio(report,"unavailable"));
                }
            });
        }
        void failedBio(JSONObject report,String status){
            finish(report!=null?"ok":status,report);
        }
        void finish(String status,JSONObject report){
            if(current!=this)return;
            boolean can=available(),paired=prefs.contains(PAIR);
            JSONObject out=new JSONObject();
            try{
                out.put("id",id).put("status",status).put("paired",paired)
                   .put("canBio",can).put("bio",paired&&prefs.contains(BIO));
                if(report!=null&&"ok".equals(status))out.put("report",report);
            }catch(Exception ignored){return;}
            activity.runOnUiThread(()->{
                if(current!=this||!visible())return;
                current=null;
                reply.postMessage(out.toString());
            });
        }
    }

    // Keep references to API 28 biometric classes out of the PIN-only path.
    private interface Result {void complete(Cipher cipher,String status);}
    private static class Prompt {
        static boolean available(Context context){
            if(Build.VERSION.SDK_INT>=29){
                BiometricManager m=context.getSystemService(BiometricManager.class);
                return m!=null&&(Build.VERSION.SDK_INT>=30?
                    m.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG):
                    m.canAuthenticate())==BiometricManager.BIOMETRIC_SUCCESS;
            }
            FingerprintManager m=context.getSystemService(FingerprintManager.class);
            return m!=null&&m.isHardwareDetected()&&m.hasEnrolledFingerprints();
        }
        static void ask(MainActivity activity,CancellationSignal signal,Cipher cipher,boolean enrolling,Result done){
            BiometricPrompt.Builder b=new BiometricPrompt.Builder(activity)
                .setTitle(enrolling?"Activer la biométrie":"Audience Météo74")
                .setSubtitle("Confirmez votre identité")
                .setNegativeButton(enrolling?"Plus tard":"Utiliser le code",activity.getMainExecutor(),
                    (dialog,which)->done.complete(null,"cancelled"));
            if(Build.VERSION.SDK_INT>=30)b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG);
            b.build().authenticate(new BiometricPrompt.CryptoObject(cipher),signal,activity.getMainExecutor(),
                new BiometricPrompt.AuthenticationCallback(){
                    @Override public void onAuthenticationError(int error,CharSequence message){
                        done.complete(null,error==BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED
                            ||error==BiometricPrompt.BIOMETRIC_ERROR_CANCELED?"cancelled":"unavailable");
                    }
                    @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
                        BiometricPrompt.CryptoObject crypto=result.getCryptoObject();
                        done.complete(crypto==null?null:crypto.getCipher(),"unavailable");
                    }
                });
        }
    }
}
