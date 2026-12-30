package com.shinbros.gostoplive;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;

public final class GameActivity extends Activity {
    static final String HOME="https://gostoplive.com/";
    WebView game;
    FrameLayout root;
    View full;
    WebChromeClient.CustomViewCallback callback;
    static boolean local(Uri u) {
        return u!=null && "https".equals(u.getScheme()) && "gostoplive.com".equals(u.getEncodedAuthority());
    }
    void immersive() {
        if (Build.VERSION.SDK_INT>=30) {
            WindowInsetsController controller=getWindow().getInsetsController();
            if(controller!=null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else getWindow().getDecorView().setSystemUiVisibility(5894);
    }
    public void onWindowFocusChanged(boolean yes){super.onWindowFocusChanged(yes);if(yes)immersive();}
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root=new FrameLayout(this);
        root.setBackgroundColor(0xff122a20);
        setContentView(root);
        if(Build.VERSION.SDK_INT>=30) {
            root.setOnApplyWindowInsetsListener((v,i)->{
                android.graphics.Insets safe=i.getInsets(WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(safe.left,safe.top,safe.right,safe.bottom);
                return i;
            });
        }
        game=new WebView(this);
        root.addView(game,-1,-1);
        game.setBackgroundColor(0xff122a20);
        WebSettings settings=game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100);
        game.setWebChromeClient(new WebChromeClient(){
            public void onShowCustomView(View v,CustomViewCallback cb){
                if(full!=null){cb.onCustomViewHidden();return;}
                full=v;callback=cb;root.addView(v,-1,-1);immersive();
            }
            public void onHideCustomView(){hideFull();}
        });
        game.setWebViewClient(new WebViewClient(){
            public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest request){
                Uri u=request.getUrl();
                if(!local(u)||!"GET".equals(request.getMethod()))return null;
                String p=u.getPath();
                if(p==null||p.equals("/"))p="/index.html";
                if(!p.matches("/(dev-invites/)?[a-zA-Z0-9_-]+[.](html|js|css)"))return null;
                String type=p.endsWith(".js")?"application/javascript":p.endsWith(".css")?"text/css":"text/html";
                try{return new WebResourceResponse(type,"UTF-8",getAssets().open("game"+p));}
                catch(IOException missing){return null;}
            }
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
                Uri u=req.getUrl();
                if(local(u))return false;
                if(req.isForMainFrame() && req.hasGesture() && ("https".equals(u.getScheme())||"mailto".equals(u.getScheme()))){
                    try{startActivity(new Intent("mailto".equals(u.getScheme())?Intent.ACTION_SENDTO:Intent.ACTION_VIEW,u));}
                    catch(ActivityNotFoundException e){Toast.makeText(GameActivity.this,"No compatible app installed",Toast.LENGTH_SHORT).show();}
                }
                return true;
            }
        });
        if(state==null||game.restoreState(state)==null)open(getIntent());
    }
    void hideFull(){
        if(full!=null){root.removeView(full);full=null;WebChromeClient.CustomViewCallback cb=callback;callback=null;cb.onCustomViewHidden();immersive();}
    }
    void open(Intent i){
        Uri u=i.getData();
        game.loadUrl(local(u)&&"/".equals(u.getEncodedPath())?u.toString():HOME);
    }
    protected void onNewIntent(Intent i){
        super.onNewIntent(i);
        if(local(i.getData()) && "/".equals(i.getData().getEncodedPath()))
            new AlertDialog.Builder(this).setMessage("Open this GoStop link and leave the current screen?").setNegativeButton("Cancel",null).setPositiveButton("Open",(d,x)->open(i)).show();
    }
    public void onBackPressed(){
        if(full!=null)hideFull();
        else if(game.canGoBack())game.goBack();
        else moveTaskToBack(true);
    }
    protected void onPause(){game.onPause();super.onPause();}
    protected void onResume(){super.onResume();game.onResume();immersive();}
    protected void onSaveInstanceState(Bundle s){game.saveState(s);super.onSaveInstanceState(s);}
    protected void onDestroy(){hideFull();root.removeAllViews();game.destroy();super.onDestroy();}
}
