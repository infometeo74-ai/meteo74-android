package fr.meteo74.android;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.widget.FrameLayout;
import android.view.ViewGroup;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;

public class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private WebView web;
    private OwnerAccess owner;
    private GeolocationPermissions.Callback pendingGeo;
    private String pendingOrigin;
    private AppUpdater updater;
    private static final int REQUEST_NOTIFICATIONS=76;
    private boolean locationRequestActive,notificationRequestActive,resumed;
    boolean ownerVisible(){return resumed && !isFinishing() && !isDestroyed();}
    private final SharedPreferences.OnSharedPreferenceChangeListener updateListener=(prefs,key)->{
        if(UpdateAlerts.AVAILABLE.equals(key))showUpdateBadge();
    };
    private final Runnable askNotifications=this::requestUpdateNotifications;
    private final Runnable checkForUpdates=new Runnable(){
        @Override public void run(){
            if(!resumed)return;
            UpdateCheckService.foreground(MainActivity.this);
            web.postDelayed(this,UpdateCheckService.FOREGROUND_INTERVAL);
        }
    };

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
        // WebView does not reliably inset its HTML viewport with View.setPadding.
        // Insets belong to a native parent, so fixed HTML elements also stay safe.
        FrameLayout safeArea = new FrameLayout(this);
        web = new WebView(this);
        safeArea.addView(web,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
        ViewCompat.setOnApplyWindowInsetsListener(safeArea,(view,insets) -> {
            Insets bars=insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets keyboard=insets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,keyboard.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(safeArea);
        ViewCompat.requestApplyInsets(safeArea);
        applyAppearance(safeArea,getPreferences(MODE_PRIVATE).getString("theme","system"));
        // Android WebView may inherit light mode from the Activity. Accept only
        // the embedded app's top-level document and the three appearance choices.
        if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            owner=new OwnerAccess(this,web,ORIGIN);
            WebViewCompat.addWebMessageListener(web,"Meteo74PrivateScreen",Collections.singleton(ORIGIN),
                (view,message,origin,mainFrame,reply) -> {
                    if(!mainFrame||message.getType()!=WebMessageCompat.TYPE_STRING)return;
                    String action=message.getData();
                    if("protect".equals(action))getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                    if("release".equals(action))getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                });
            WebViewCompat.addWebMessageListener(web,"Meteo74Appearance",Collections.singleton(ORIGIN),
                (view,message,origin,mainFrame,reply) -> {
                    if(!mainFrame||message.getType()!=WebMessageCompat.TYPE_STRING)return;
                    String choice=message.getData();
                    if(!"system".equals(choice)&&!"dark".equals(choice)&&!"light".equals(choice))return;
                    boolean dark=applyAppearance(safeArea,choice);
                    getPreferences(MODE_PRIVATE).edit().putString("theme",choice).apply();
                    if("system".equals(choice))reply.postMessage(dark?"dark":"light");
                });
        }
        updater=new AppUpdater(this);
        UpdateAlerts.prefs(this).registerOnSharedPreferenceChangeListener(updateListener);
        UpdateCheckService.schedule(this);
        WebSettings settings = web.getSettings();
        settings.setUserAgentString(settings.getUserAgentString() + " Meteo74/" + UpdateConfig.VERSION_NAME + " (fr.meteo74.android)");
        settings.setJavaScriptEnabled(true);
        // The dashboard starts visible webcam videos muted, before the first tap.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportZoom(false);
        settings.setUserAgentString(settings.getUserAgentString() + " Meteo74Android/"+UpdateConfig.VERSION_NAME);
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder().addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view,String url) {
                if((ORIGIN+"/assets/web/index.html").equals(url))showUpdateBadge();
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon) {
                if(owner!=null)owner.cancel();
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(ORIGIN + "/live/inforoute/")) {
                    if (!"GET".equals(request.getMethod()) || request.isForMainFrame())
                        return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", null, null);
                    try {
                        InforouteWebcam.Snapshot image = InforouteWebcam.snapshot(url.substring(ORIGIN.length()));
                        java.util.Map<String, String> headers = new java.util.HashMap<>();
                        headers.put("Cache-Control", "no-store");
                        if (image.lastModified != null) headers.put("Last-Modified", image.lastModified);
                        return new WebResourceResponse("image/jpeg", null, 200, "OK", headers,
                            new java.io.ByteArrayInputStream(image.bytes));
                    } catch (java.io.IOException e) {
                        return new WebResourceResponse("text/plain", "utf-8", 503, "Unavailable", null, null);
                    }
                }
                if ((ORIGIN + "/live/naves.jpg").equals(url)) {
                    try {
                        byte[] image = NavesWebcam.snapshot();
                        return new WebResourceResponse("image/jpeg", null, 200, "OK",
                            java.util.Collections.singletonMap("Cache-Control", "no-store"),
                            new java.io.ByteArrayInputStream(image));
                    } catch (java.io.IOException e) {
                        return new WebResourceResponse("text/plain", "utf-8", 503, "Unavailable", null, null);
                    }
                }
                return assets.shouldInterceptRequest(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request) {
                Uri uri = request.getUrl();
                if(request.isForMainFrame() && "meteo74".equals(uri.getScheme()) && "updates".equals(uri.getHost()) && web.getUrl()!=null && web.getUrl().startsWith(ORIGIN+"/assets/web/")) {
                    updater.check(); return true;
                }
                if ("appassets.androidplatform.net".equals(uri.getHost()) && "https".equals(uri.getScheme())) return false;
                // Only the player chosen in the local webcam viewer can navigate a subframe.
                if (!request.isForMainFrame() && "https".equals(uri.getScheme())
                        && "www.youtube-nocookie.com".equals(uri.getAuthority())
                        && uri.getPath() != null && uri.getPath().matches("/embed/[a-zA-Z0-9_-]{11}"))
                    return false;
                if (!request.isForMainFrame() && "https".equals(uri.getScheme())
                        && "v.angelcam.com".equals(uri.getAuthority()) && "/iframe".equals(uri.getPath())
                        && uri.getQueryParameter("v") != null && uri.getQueryParameter("v").matches("[a-z0-9]{10}"))
                    return false;
                if ("https".equals(uri.getScheme()) && request.isForMainFrame()) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,uri)); } catch(Exception e) { Toast.makeText(MainActivity.this,"Aucun navigateur disponible.",Toast.LENGTH_SHORT).show(); }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!ORIGIN.equals(origin) && !(ORIGIN+"/").equals(origin)) { callback.invoke(origin,false,false); return; }
                if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin,true,false);
                } else {
                    pendingOrigin=origin; pendingGeo=callback;
                    requestLocationIfPending();
                }
            }
            @Override public void onGeolocationPermissionsHidePrompt() { pendingGeo=null; pendingOrigin=null; }
        });
        web.loadUrl(ORIGIN+"/assets/web/index.html");
        openUpdateNotification(getIntent());
    }

    private void showUpdateBadge(){
        if(isDestroyed()||web==null)return;
        web.evaluateJavascript("window.meteoApp && window.meteoApp.setUpdateAvailable("
            +UpdateAlerts.available(this)+")",null);
    }

    private void openUpdateNotification(Intent intent){
        if(intent==null||!UpdateAlerts.OPEN.equals(intent.getAction()))return;
        intent.setAction(null);
        if(UpdateAlerts.available(this))updater.check();
    }

    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        openUpdateNotification(intent);
    }

    private void requestLocationIfPending(){
        if(pendingGeo==null||locationRequestActive||notificationRequestActive)return;
        locationRequestActive=true;
        requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},74);
    }

    // Let the first location prompt finish before Android asks about updates.
    private void requestUpdateNotifications(){
        if(Build.VERSION.SDK_INT<33||!resumed||isFinishing()||locationRequestActive
                ||notificationRequestActive||!hasWindowFocus())return;
        SharedPreferences prefs=UpdateAlerts.prefs(this);
        if(prefs.getBoolean("asked",false)
                ||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)return;
        prefs.edit().putBoolean("asked",true).apply();
        notificationRequestActive=true;
        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},REQUEST_NOTIFICATIONS);
    }

    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(web!=null&&focused&&resumed){
            web.removeCallbacks(askNotifications);
            web.postDelayed(askNotifications,1500);
        }
    }
    private boolean applyAppearance(FrameLayout safeArea,String choice) {
        boolean night=(getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        boolean dark="dark".equals(choice)||("system".equals(choice)&&night);
        int color=dark?0xFF0E1B29:0xFFF2F6FB;
        safeArea.setBackgroundColor(color);
        web.setBackgroundColor(color);
        if(Build.VERSION.SDK_INT<35) {
            getWindow().setStatusBarColor(color);
            // Before API 26 the navigation buttons always remain white.
            getWindow().setNavigationBarColor(Build.VERSION.SDK_INT<26?0xFF0E1B29:color);
        }
        WindowInsetsControllerCompat bars=WindowCompat.getInsetsController(getWindow(),safeArea);
        bars.setAppearanceLightStatusBars(!dark);
        bars.setAppearanceLightNavigationBars(!dark);
        return dark;
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==REQUEST_NOTIFICATIONS){
            notificationRequestActive=false;
            UpdateAlerts.refresh(this);
            requestLocationIfPending();
        }
        if(code==74)locationRequestActive=false;
        if(code==74 && pendingGeo!=null) {
            boolean granted=checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            pendingGeo.invoke(pendingOrigin,granted,false);pendingGeo=null;pendingOrigin=null;
        }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.meteoApp && window.meteoApp.back()", result -> { if(!"true".equals(result)) finish(); });
    }
    @Override protected void onPause() {
        resumed=false;
        if(owner!=null)owner.cancel();
        web.removeCallbacks(checkForUpdates);
        web.removeCallbacks(askNotifications);
        super.onPause();
        web.evaluateJavascript("window.meteoApp && window.meteoApp.pause()",null);
        web.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        resumed=true;
        web.onResume();
        web.evaluateJavascript("window.meteoApp && window.meteoApp.resume()",null);
        UpdateAlerts.refresh(this);
        showUpdateBadge();
        checkForUpdates.run();
        web.postDelayed(askNotifications,1500);
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){super.onActivityResult(requestCode,resultCode,data);if(requestCode==AppUpdater.INSTALL_PERMISSION_REQUEST)updater.resumeInstallation();}
    @Override protected void onDestroy(){
        if(owner!=null)owner.close();
        UpdateAlerts.prefs(this).unregisterOnSharedPreferenceChangeListener(updateListener);
        if(pendingGeo!=null)pendingGeo.invoke(pendingOrigin,false,false);
        if(updater!=null)updater.close();
        web.destroy();
        super.onDestroy();
    }
}
