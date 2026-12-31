package com.steelstorm.game;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Thin native shell for the web build. The game is served from the APK's assets
 * through a virtual https origin, so ES modules, import maps and localStorage all
 * behave exactly like they do on the desktop build.
 */
public class MainActivity extends Activity {
  private static final String TAG = "STEEL-STORM";
  private static final String ORIGIN = "https://appassets.androidplatform.net/";
  private static final String START_URL = ORIGIN + "index.html";

  // The game exposes window.__steel (state() / togglePause()) in src/main.js.
  // Pausing writes the run snapshot, so backgrounding the app preserves progress.
  private static final String PAUSE_JS =
      "(function(){try{var g=window.__steel;if(g&&typeof g.state==='function'){var s=g.state();"
      + "if(s==='playing'||s==='levelup'){g.togglePause(true);return 1;}}}catch(e){}return 0;})()";
  private static final String BACK_JS =
      "(function(){try{var g=window.__steel;if(!g)return 'none';var s=(typeof g.state==='function')?g.state():'';"
      + "if(s==='playing'||s==='levelup'){g.togglePause(true);return 'paused';}return 'other';}catch(e){return 'error';}})()";

  private WebView webView;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT < 30) {
      getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
    }

    if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
      WebView.setWebContentsDebuggingEnabled(true);
    }

    webView = new WebView(this);
    webView.setLayoutParams(new ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    webView.setBackgroundColor(Color.BLACK);
    webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
    webView.setLongClickable(false);
    webView.setOnLongClickListener(v -> true);

    WebSettings s = webView.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setAllowFileAccessFromFileURLs(false);
    s.setAllowUniversalAccessFromFileURLs(false);
    s.setSupportZoom(false);
    s.setBuiltInZoomControls(false);
    s.setDisplayZoomControls(false);
    s.setUseWideViewPort(false);
    s.setLoadWithOverviewMode(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    // 更新安装包后必须立即读取新 APK 内的资源, 不能复用旧版 WebView 缓存
    s.setCacheMode(WebSettings.LOAD_NO_CACHE);

    webView.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (uri != null && "appassets.androidplatform.net".equals(uri.getHost())) {
          return serveAsset(uri);
        }
        return null;
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        return uri == null || !"appassets.androidplatform.net".equals(uri.getHost());
      }

      @Override
      public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
        Log.e(TAG, "WebView error " + errorCode + ": " + description + " @ " + failingUrl);
      }
    });

    webView.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onConsoleMessage(ConsoleMessage message) {
        Log.d(TAG, message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
        return true;
      }
    });

    setContentView(webView);
    applyImmersive();
    webView.clearCache(true);
    webView.loadUrl(START_URL);
  }

  private WebResourceResponse serveAsset(Uri uri) {
    String path = uri.getPath();
    if (path == null) path = "/index.html";
    while (path.startsWith("/")) path = path.substring(1);
    if (path.isEmpty()) path = "index.html";
    if (path.contains("..")) return notFound();

    try {
      InputStream in = getAssets().open(path);
      String mime = mimeFor(path);
      String encoding = isText(mime) ? "utf-8" : null;
      Map<String, String> headers = new HashMap<>();
      headers.put("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      headers.put("Pragma", "no-cache");
      headers.put("Expires", "0");
      return new WebResourceResponse(mime, encoding, 200, "OK", headers, in);
    } catch (IOException err) {
      Log.w(TAG, "missing asset: " + path);
      return notFound();
    }
  }

  private static WebResourceResponse notFound() {
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
        null, new ByteArrayInputStream(new byte[0]));
  }

  private static boolean isText(String mime) {
    return mime.startsWith("text/") || mime.contains("javascript")
        || mime.contains("json") || mime.contains("svg") || mime.contains("xml");
  }

  private static String mimeFor(String path) {
    String p = path.toLowerCase(Locale.ROOT);
    if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
    if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".json") || p.endsWith(".map")) return "application/json";
    if (p.endsWith(".svg")) return "image/svg+xml";
    if (p.endsWith(".png")) return "image/png";
    if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
    if (p.endsWith(".webp")) return "image/webp";
    if (p.endsWith(".gif")) return "image/gif";
    if (p.endsWith(".ico")) return "image/x-icon";
    if (p.endsWith(".glb")) return "model/gltf-binary";
    if (p.endsWith(".mp3")) return "audio/mpeg";
    if (p.endsWith(".wav")) return "audio/wav";
    if (p.endsWith(".ogg")) return "audio/ogg";
    if (p.endsWith(".woff")) return "font/woff";
    if (p.endsWith(".woff2")) return "font/woff2";
    if (p.endsWith(".ttf")) return "font/ttf";
    return "application/octet-stream";
  }

  private void applyImmersive() {
    Window window = getWindow();
    if (Build.VERSION.SDK_INT >= 30) {
      window.setDecorFitsSystemWindows(false);
      View decor = window.getDecorView();
      WindowInsetsController controller = decor.getWindowInsetsController();
      if (controller != null) {
        controller.hide(WindowInsets.Type.systemBars());
        controller.setSystemBarsBehavior(
            WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      }
    } else {
      window.getDecorView().setSystemUiVisibility(
          View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
              | View.SYSTEM_UI_FLAG_FULLSCREEN
              | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
              | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
              | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
              | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) applyImmersive();
  }

  @Override
  protected void onResume() {
    super.onResume();
    applyImmersive();
    if (webView != null) webView.onResume();
  }

  @Override
  protected void onPause() {
    if (webView != null) {
      final WebView view = webView;
      view.evaluateJavascript(PAUSE_JS, value -> {
        if (webView != null) webView.onPause();
      });
    }
    super.onPause();
  }

  @Override
  public void onBackPressed() {
    if (webView == null) {
      super.onBackPressed();
      return;
    }
    webView.evaluateJavascript(BACK_JS, value -> {
      String state = value == null ? "" : value.replace("\"", "");
      if (!"paused".equals(state)) {
        finish();
      }
    });
  }

  @Override
  protected void onDestroy() {
    if (webView != null) {
      ViewGroup parent = (ViewGroup) webView.getParent();
      if (parent != null) parent.removeView(webView);
      webView.destroy();
      webView = null;
    }
    super.onDestroy();
  }
}
