package com.direstats.app;

import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONException;

@CapacitorPlugin(name = "SinfoniaScraper")
public class SinfoniaScraperPlugin extends Plugin {

    private WebView hiddenWebView;

    @PluginMethod
    public void getDesignations(PluginCall call) {
        String username = call.getString("username");
        String password = call.getString("password");

        if (username == null || password == null) {
            call.reject("Username and password are required");
            return;
        }

        getBridge().executeOnMainThread(() -> {
            if (hiddenWebView == null) {
                hiddenWebView = new WebView(getContext());
                hiddenWebView.getSettings().setJavaScriptEnabled(true);
                hiddenWebView.getSettings().setDomStorageEnabled(true);
                hiddenWebView.getSettings().setUserAgentString("Mozilla/5.0 (Linux; Android 10; Pixel 4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.114 Mobile Safari/537.36");
            }

            hiddenWebView.setWebViewClient(new WebViewClient() {
                private boolean loginAttempted = false;

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (url.contains("login.asp") && !loginAttempted) {
                        loginAttempted = true;
                        // Script to fill login form and submit
                        // Note: Selectors like 'username' and 'password' might need adjustment based on Sinfonia4You's real HTML
                        String loginScript = "document.getElementsByName('username')[0].value = '" + username + "';" +
                                             "document.getElementsByName('password')[0].value = '" + password + "';" +
                                             "document.forms[0].submit();";
                        view.evaluateJavascript(loginScript, null);
                    } else if (url.contains("default.asp") || url.contains("designazioni")) {
                        // We are likely logged in. Now we navigate to designations or parse if we are already there.
                        // For Sinfonia4You, you might need to navigate to the specific page.
                        // This is a generic parser for a table.
                        String parseScript = "(function() {" +
                                "  var results = [];" +
                                "  var tables = document.querySelectorAll('table');" +
                                "  var targetTable = tables[tables.length - 1];" + // Heuristic: designations are often in the last table
                                "  if (!targetTable) return JSON.stringify([]);" +
                                "  var rows = targetTable.querySelectorAll('tr');" +
                                "  for (var i = 1; i < rows.length; i++) {" + // Skip header
                                "    var cols = rows[i].querySelectorAll('td');" +
                                "    if (cols.length >= 4) {" +
                                "      results.push({" +
                                "        data: cols[0].innerText.trim()," +
                                "        categoria: cols[1].innerText.trim()," +
                                "        squadre: cols[2].innerText.trim()," +
                                "        luogo: cols[3].innerText.trim()" +
                                "      });" +
                                "    }" +
                                "  }" +
                                "  return JSON.stringify(results);" +
                                "})()";

                        view.evaluateJavascript(parseScript, new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String value) {
                                try {
                                    // Remove quotes from evaluateJavascript result if it's a stringified JSON
                                    if (value.startsWith("\"") && value.endsWith("\"")) {
                                        value = value.substring(1, value.length() - 1).replace("\\\"", "\"");
                                    }
                                    JSONArray jsonArray = new JSONArray(value);
                                    JSObject ret = new JSObject();
                                    ret.put("designations", jsonArray);
                                    call.resolve(ret);
                                } catch (JSONException e) {
                                    call.reject("Parsing error: " + e.getMessage());
                                }
                            }
                        });
                    }
                }
            });

            hiddenWebView.loadUrl("https://www.sinfonia4you.it/sicurezza/login.asp");
        });
    }
}
