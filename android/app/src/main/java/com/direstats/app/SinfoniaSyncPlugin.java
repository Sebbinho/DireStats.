package com.direstats.app;

import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(name = "SinfoniaSync")
public class SinfoniaSyncPlugin extends Plugin {

    private WebView hiddenWebView;
    private static final String LOGIN_URL = "https://www.sinfonia4you.it/sicurezza/login.asp";

    @PluginMethod
    public void syncPartite(PluginCall call) {
        String username = call.getString("username");
        String password = call.getString("password");

        if (username == null || password == null) {
            call.reject("Username e Password sono obbligatori");
            return;
        }

        // Eseguiamo tutto sul Main Thread perché la WebView richiede il thread UI
        new Handler(Looper.getMainLooper()).post(() -> {
            initWebView(call, username, password);
        });
    }

    private void initWebView(PluginCall call, String username, String password) {
        if (hiddenWebView == null) {
            hiddenWebView = new WebView(getContext());
            hiddenWebView.getSettings().setJavaScriptEnabled(true);
            hiddenWebView.getSettings().setDomStorageEnabled(true);
            // User Agent desktop/moderno per evitare blocchi mobile
            hiddenWebView.getSettings().setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36");
        }

        // Pulizia cookie per una sessione pulita
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.removeAllCookies(null);

        hiddenWebView.setWebViewClient(new WebViewClient() {
            boolean loginAttempted = false;
            boolean scrapingDone = false;

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);

                // FASE 1: Login
                if (url.contains("login.asp") && !loginAttempted) {
                    loginAttempted = true;
                    
                    // Script per inserire credenziali e cliccare il tasto login
                    // Nota: i nomi dei campi 'username' e 'password' sono i più comuni, 
                    // potrebbero richiedere aggiustamenti basati sull'HTML esatto di Sinfonia4You.
                    String loginJs = "document.querySelector('input[name=\"username\"], #username').value = '" + username + "';" +
                                    "document.querySelector('input[name=\"password\"], #password').value = '" + password + "';" +
                                    "document.querySelector('input[type=\"submit\"], button[type=\"submit\"], .btn-login').click();";
                    
                    view.evaluateJavascript(loginJs, null);
                } 
                
                // FASE 2: Navigazione e Scraping (intercettiamo la pagina delle gare o la home post-login)
                else if ((url.contains("default.asp") || url.contains("Designazioni") || url.contains("Gare")) && !scrapingDone) {
                    
                    // Script per estrarre i dati dalla tabella designazioni
                    String scrapeJs = "(function() {" +
                            "  var partite = [];" +
                            "  var rows = document.querySelectorAll('table tr');" +
                            "  rows.forEach(function(row) {" +
                            "    var cells = row.querySelectorAll('td');" +
                            "    if (cells.length >= 5) {" +
                            "      partite.push({" +
                            "        data: cells[0].innerText.trim()," +
                            "        categoria: cells[1].innerText.trim()," +
                            "        squadraCasa: cells[2].innerText.trim()," +
                            "        squadraOspite: cells[3].innerText.trim()," +
                            "        localita: cells[4].innerText.trim()" +
                            "      });" +
                            "    }" +
                            "  });" +
                            "  return JSON.stringify(partite);" +
                            "})();";

                    view.evaluateJavascript(scrapeJs, value -> {
                        if (value == null || value.equals("null") || value.equals("[]")) {
                            // Se siamo ancora in home, potremmo dover cliccare sul link "Designazioni"
                            view.evaluateJavascript("document.querySelector('a[href*=\"Designazioni\"]').click();", null);
                        } else {
                            scrapingDone = true;
                            try {
                                // Rimuoviamo gli apici extra dal ritorno di evaluateJavascript
                                String jsonStr = value;
                                if (jsonStr.startsWith("\"") && jsonStr.endsWith("\"")) {
                                    jsonStr = jsonStr.substring(1, jsonStr.length() - 1).replace("\\\"", "\"");
                                }
                                JSONArray jsonArray = new JSONArray(jsonStr);
                                JSArray jsArray = new JSArray();
                                for (int i = 0; i < jsonArray.length(); i++) {
                                    JSONObject obj = jsonArray.getJSONObject(i);
                                    JSObject item = new JSObject();
                                    item.put("data", obj.getString("data"));
                                    item.put("categoria", obj.getString("categoria"));
                                    item.put("squadraCasa", obj.getString("squadraCasa"));
                                    item.put("squadraOspite", obj.getString("squadraOspite"));
                                    item.put("localita", obj.getString("localita"));
                                    jsArray.put(item);
                                }
                                JSObject ret = new JSObject();
                                ret.put("partite", jsArray);
                                call.resolve(ret);
                            } catch (Exception e) {
                                call.reject("Errore nel parsing dei dati: " + e.getMessage());
                            }
                        }
                    });
                }
            }

            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                call.reject("Errore di caricamento: " + description);
            }
        });

        hiddenWebView.loadUrl(LOGIN_URL);
    }
}
