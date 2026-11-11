package com.direstats.app;

import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "SinfoniaSync")
public class SinfoniaSyncPlugin extends Plugin {

    private WebView browserView;
    private FrameLayout mainContainer;
    private static final String PREFS_NAME = "secret_s4y_creds";
    private static final String KEY_USERNAME = "s4y_user";
    private static final String KEY_PASSWORD = "s4y_pass";

    // 1. ARCHIVIAZIONE SICURA LOCALE (Android Keystore / EncryptedSharedPreferences)
    @PluginMethod
    public void saveCredentials(PluginCall call) {
        String username = call.getString("username");
        String password = call.getString("password");

        if (username == null || password == null) {
            call.reject("Username e password sono obbligatori");
            return;
        }

        try {
            MasterKey masterKey = new MasterKey.Builder(getContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();

            SharedPreferences encryptedPrefs = EncryptedSharedPreferences.create(
                    getContext(),
                    PREFS_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );

            encryptedPrefs.edit()
                    .putString(KEY_USERNAME, username)
                    .putString(KEY_PASSWORD, password)
                    .apply();

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("message", "Credenziali salvate in modo sicuro (Zero-Trust Locale)");
            call.resolve(ret);

        } catch (Exception e) {
            Log.e("SinfoniaSync", "Errore salvataggio credenziali: " + e.getMessage());
            call.reject("Errore salvataggio credenziali: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getCredentials(PluginCall call) {
        try {
            MasterKey masterKey = new MasterKey.Builder(getContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();

            SharedPreferences encryptedPrefs = EncryptedSharedPreferences.create(
                    getContext(),
                    PREFS_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );

            String username = encryptedPrefs.getString(KEY_USERNAME, null);
            String password = encryptedPrefs.getString(KEY_PASSWORD, null);

            if (username == null || password == null) {
                call.reject("Nessuna credenziale salvata");
                return;
            }

            JSObject ret = new JSObject();
            ret.put("username", username);
            ret.put("password", password);
            call.resolve(ret);

        } catch (Exception e) {
            Log.e("SinfoniaSync", "Errore lettura credenziali: " + e.getMessage());
            call.reject("Errore lettura credenziali: " + e.getMessage());
        }
    }

    @PluginMethod
    public void clearCredentials(PluginCall call) {
        try {
            MasterKey masterKey = new MasterKey.Builder(getContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();

            SharedPreferences encryptedPrefs = EncryptedSharedPreferences.create(
                    getContext(),
                    PREFS_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );

            encryptedPrefs.edit()
                    .remove(KEY_USERNAME)
                    .remove(KEY_PASSWORD)
                    .apply();

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("message", "Credenziali eliminate in modo sicuro");
            call.resolve(ret);

        } catch (Exception e) {
            Log.e("SinfoniaSync", "Errore eliminazione credenziali: " + e.getMessage());
            call.reject("Errore eliminazione credenziali: " + e.getMessage());
        }
    }

    @PluginMethod
    public void syncPartite(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            mainContainer = new FrameLayout(getContext());
            mainContainer.setBackgroundColor(Color.parseColor("#161616"));

            browserView = new WebView(getContext());
            WebSettings s = browserView.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowUniversalAccessFromFileURLs(true);
            s.setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
            
            int totalBarHeight = 220; 

            FrameLayout.LayoutParams webParams = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 
                    ViewGroup.LayoutParams.MATCH_PARENT
            );
            webParams.bottomMargin = totalBarHeight; 
            mainContainer.addView(browserView, webParams);

            LinearLayout buttonsBar = new LinearLayout(getContext());
            buttonsBar.setOrientation(LinearLayout.HORIZONTAL);
            buttonsBar.setGravity(Gravity.CENTER);
            buttonsBar.setPadding(35, 10, 35, 45); 
            buttonsBar.setBackgroundColor(Color.parseColor("#111111"));
            
            int btnHeight = 140; 
            float cornerRadius = 40f;

            Button closeBtn = new Button(getContext());
            closeBtn.setText("CHIUDI");
            closeBtn.setTextColor(Color.WHITE);
            closeBtn.setTypeface(null, Typeface.BOLD);
            GradientDrawable closeShape = new GradientDrawable();
            closeShape.setColor(Color.parseColor("#1c1c1e"));
            closeShape.setCornerRadius(cornerRadius);
            closeBtn.setBackground(closeShape);
            
            LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(0, btnHeight, 1.0f);
            cp.rightMargin = 15;
            buttonsBar.addView(closeBtn, cp);

            Button downloadBtn = new Button(getContext());
            downloadBtn.setText("SCARICA");
            downloadBtn.setTextColor(Color.BLACK);
            downloadBtn.setTypeface(null, Typeface.BOLD);
            GradientDrawable downShape = new GradientDrawable();
            downShape.setColor(Color.parseColor("#67cf21"));
            downShape.setCornerRadius(cornerRadius);
            downloadBtn.setBackground(downShape);
            
            LinearLayout.LayoutParams dp = new LinearLayout.LayoutParams(0, btnHeight, 1.0f);
            dp.leftMargin = 15;
            buttonsBar.addView(downloadBtn, dp);

            FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 
                    totalBarHeight
            );
            barParams.gravity = Gravity.BOTTOM;
            mainContainer.addView(buttonsBar, barParams);

            getActivity().addContentView(mainContainer, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));

            closeBtn.setOnClickListener(v -> {
                call.reject("Sincronizzazione annullata dall'utente");
                removeBrowser();
            });
            downloadBtn.setOnClickListener(v -> estraiDati(browserView, call));

            browserView.setWebViewClient(new WebViewClient());
            browserView.loadUrl("https://servizi.aia-figc.it/sinfonia4you/");
        });
    }

    private void estraiDati(WebView view, PluginCall call) {
        String scrapeJs = "(function(){ " +
                "  var partite = []; " +
                "  var cleanCat = function(c) { " +
                "    c = c.toUpperCase(); " +
                "    var type = 'PROV'; " +
                "    if(/REGION/.test(c)) type = 'REG'; " +
                "    if(/NAZION/.test(c)) type = 'NAZ'; " +
                "    if(/JUNIORES/.test(c)) return 'U19 ' + type; " +
                "    if(/ALLIEVI/.test(c)) return 'ALLIEVI ' + type; " +
                "    if(/GIOVANISSIMI/.test(c)) return 'GIOV ' + type; " +
                "    var uMatch = c.match(/U(\\d+)/); " +
                "    if(uMatch) return uMatch[0] + ' ' + type; " +
                "    return c.length > 15 ? c.substring(0, 15) : c; " +
                "  }; " +
                "  var scan = function(win) { " +
                "    try { " +
                "      var rows = win.document.querySelectorAll('tr'); " +
                "      rows.forEach(r => { " +
                "        var c = r.querySelectorAll('td'); " +
                "        if(c.length >= 10) { " +
                "          var text = c[0].innerText.trim(); " +
                "          var match = text.match(/^(\\d{2}\\/\\d{2}\\/(\\d{4}|\\d{2}))/); " +
                "          if(match) { " +
                "            var dataStr = match[1]; " +
                "            var casa = c[4].innerText.trim(); " +
                "            var cat = c[2].innerText.trim(); " +
                "            if(!casa || casa.toUpperCase().includes('PERSONALE') || casa.toUpperCase().includes('VIA GIULIA')) return; " +
                "            partite.push({ " +
                "              data: dataStr, " +
                "              categoria: cleanCat(cat), " +
                "              squadraCasa: casa, " +
                "              squadraOspite: c[5].innerText.trim(), " +
                "              km: c[8].innerText.trim(), " + 
                "              importo: c[9].innerText.trim() " + 
                "            }); " +
                "          } " +
                "        } " +
                "      }); " +
                "      for(var i=0; i<win.frames.length; i++) scan(win.frames[i]); " +
                "    } catch(e){} " +
                "  }; " +
                "  scan(window); " +
                "  return JSON.stringify(partite); " +
                "})();";

        view.evaluateJavascript(scrapeJs, value -> {
            try {
                String clean = (value != null && value.startsWith("\"")) ? value.substring(1, value.length() - 1).replace("\\\"", "\"") : value;
                JSONArray arr = new JSONArray(clean);
                JSArray jsArray = new JSArray();
                for(int idx=0; idx < arr.length(); idx++) {
                    JSONObject o = arr.getJSONObject(idx);
                    JSObject p = new JSObject();
                    p.put("data", o.getString("data"));
                    p.put("categoria", o.getString("categoria"));
                    p.put("squadraCasa", o.getString("squadraCasa"));
                    p.put("squadraOspite", o.getString("squadraOspite"));
                    
                    String kmRaw = o.getString("km").replace(",", ".");
                    kmRaw = kmRaw.replaceAll("[^0-9.]", "");
                    try { p.put("km", Double.parseDouble(kmRaw.isEmpty() ? "0" : kmRaw)); } catch(Exception e){ p.put("km", 0.0); }

                    String impRaw = o.getString("importo").replace(",", ".");
                    impRaw = impRaw.replaceAll("[^0-9.]", "");
                    try { p.put("importo", Double.parseDouble(impRaw.isEmpty() ? "0" : impRaw)); } catch(Exception e){ p.put("importo", 0.0); }

                    jsArray.put(p);
                }
                JSObject ret = new JSObject();
                ret.put("partite", jsArray);
                call.resolve(ret);
                removeBrowser();
            } catch (Exception e) {
                call.reject("Errore: " + e.getMessage());
            }
        });
    }

    private void removeBrowser() {
        getBridge().executeOnMainThread(() -> {
            if (mainContainer != null) {
                ViewGroup parent = (ViewGroup) mainContainer.getParent();
                if (parent != null) parent.removeView(mainContainer);
                browserView.destroy();
                mainContainer = null;
            }
        });
    }
}
