package com.direstats.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONArray;
import org.json.JSONObject;

public class SinfoniaBackgroundWorker extends Worker {
    private static final String CHANNEL_ID = "direstats_sync";
    private static final String PREFS_NAME = "secret_s4y_creds";
    private static final String KEY_USERNAME = "s4y_user";
    private static final String KEY_PASSWORD = "s4y_pass";
    private static final String LAST_CHECK_KEY = "last_designation_check";
    private static final String LAST_DESIGNATIONS_KEY = "last_designations";

    public SinfoniaBackgroundWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Log.d("DireStatsWorker", "Avvio controllo designazioni in background...");

        createNotificationChannel();

        // 1. Recupero credenziali criptate (Zero-Trust Locale)
        try {
            MasterKey masterKey = new MasterKey.Builder(getApplicationContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();

            SharedPreferences prefs = EncryptedSharedPreferences.create(
                    getApplicationContext(),
                    PREFS_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );

            String user = prefs.getString(KEY_USERNAME, null);
            String pass = prefs.getString(KEY_PASSWORD, null);

            if (user == null || pass == null) {
                Log.d("DireStatsWorker", "Nessuna credenziale salvata, skip check");
                return Result.success();
            }

            // 2. Avvio WebView invisibile su Main Thread per login automatico
            new Handler(Looper.getMainLooper()).post(() -> {
                WebView bw = new WebView(getApplicationContext());
                bw.getSettings().setJavaScriptEnabled(true);
                bw.getSettings().setDomStorageEnabled(true);
                bw.getSettings().setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");

                bw.setWebViewClient(new WebViewClient() {
                    private boolean loginAttempted = false;

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        Log.d("DireStatsWorker", "Pagina caricata: " + url);

                        if (url.contains("login.asp") && !loginAttempted) {
                            loginAttempted = true;
                            // Script di login automatico
                            String loginScript = "document.getElementsByName('username')[0].value = '" + user + "';" +
                                    "document.getElementsByName('password')[0].value = '" + pass + "';" +
                                    "document.forms[0].submit();";
                            view.evaluateJavascript(loginScript, null);
                        } else if (url.contains("default.asp") || url.contains("designazioni") || url.contains("sinfonia4you")) {
                            // Dopo il login, controlla le designazioni
                            checkDesignations(view, prefs);
                        }
                    }
                });

                bw.loadUrl("https://servizi.aia-figc.it/sinfonia4you/");
            });

        } catch (Exception e) {
            Log.e("DireStatsWorker", "Errore: " + e.getMessage());
            return Result.failure();
        }

        return Result.success();
    }

    private void checkDesignations(WebView view, SharedPreferences prefs) {
        String checkScript = "(function(){ " +
                "  var partite = []; " +
                "  var scan = function(win) { " +
                "    try { " +
                "      var rows = win.document.querySelectorAll('tr'); " +
                "      rows.forEach(r => { " +
                "        var c = r.querySelectorAll('td'); " +
                "        if(c.length >= 10) { " +
                "          var text = c[0].innerText.trim(); " +
                "          var match = text.match(/^(\\d{2}\\/\\d{2}\\/(\\d{4}|\\d{2}))/); " +
                "          if(match) { " +
                "            var casa = c[4].innerText.trim(); " +
                "            if(!casa || casa.toUpperCase().includes('PERSONALE') || casa.toUpperCase().includes('VIA GIULIA')) return; " +
                "            partite.push({ " +
                "              data: match[1], " +
                "              categoria: c[2].innerText.trim(), " +
                "              squadraCasa: casa, " +
                "              squadraOspite: c[5].innerText.trim() " +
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

        view.evaluateJavascript(checkScript, value -> {
            try {
                String clean = (value != null && value.startsWith("\"")) ? value.substring(1, value.length() - 1).replace("\\\"", "\"") : value;
                JSONArray currentDesignations = new JSONArray(clean);

                // Recupera le designazioni precedenti
                String lastJson = prefs.getString(LAST_DESIGNATIONS_KEY, "[]");
                JSONArray lastDesignations = new JSONArray(lastJson);

                // Confronta per trovare nuove designazioni
                for (int i = 0; i < currentDesignations.length(); i++) {
                    JSONObject current = currentDesignations.getJSONObject(i);
                    boolean isNew = true;

                    for (int j = 0; j < lastDesignations.length(); j++) {
                        JSONObject last = lastDesignations.getJSONObject(j);
                        if (current.getString("data").equals(last.getString("data")) &&
                            current.getString("squadraCasa").equals(last.getString("squadraCasa"))) {
                            isNew = false;
                            break;
                        }
                    }

                    if (isNew && currentDesignations.length() > 0) {
                        // Nuova designazione trovata!
                        String title = "🏆 Nuova Designazione!";
                        String text = current.getString("categoria") + " - " + current.getString("squadraCasa") + " vs " + current.getString("squadraOspite");
                        sendNotification(title, text);

                        // Qui dovresti eseguire l'upsert su Supabase
                        // Nota: Questo richiede una chiamata API REST o l'integrazione del client Supabase Java
                        Log.d("DireStatsWorker", "Nuova designazione: " + text);
                    }
                }

                // Salva le designazioni correnti per il prossimo controllo
                SharedPreferences.Editor editor = prefs.edit();
                editor.putString(LAST_DESIGNATIONS_KEY, currentDesignations.toString());
                editor.putLong(LAST_CHECK_KEY, System.currentTimeMillis());
                editor.apply();

            } catch (Exception e) {
                Log.e("DireStatsWorker", "Errore parsing designazioni: " + e.getMessage());
            }
        });
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            CharSequence name = "DireStats Sync";
            String description = "Notifiche sincronizzazione designazioni";
            int importance = NotificationManager.IMPORTANCE_HIGH;
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, name, importance);
            channel.setDescription(description);

            NotificationManager notificationManager = getApplicationContext().getSystemService(NotificationManager.class);
            notificationManager.createNotificationChannel(channel);
        }
    }

    private void sendNotification(String title, String text) {
        Intent intent = new Intent(getApplicationContext(), MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        PendingIntent pendingIntent = PendingIntent.getActivity(getApplicationContext(), 0, intent, PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(getApplicationContext(), CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(text)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        NotificationManager notificationManager = getApplicationContext().getSystemService(NotificationManager.class);
        notificationManager.notify((int) System.currentTimeMillis(), builder.build());
    }
}
