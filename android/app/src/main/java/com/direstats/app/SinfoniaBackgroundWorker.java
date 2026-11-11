package com.direstats.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

public class SinfoniaBackgroundWorker extends Worker {
    private static final String CHANNEL_ID = "direstats_sync";

    public SinfoniaBackgroundWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Log.d("DireStatsWorker", "Avvio controllo designazioni in background...");

        // 1. Recupero credenziali criptate (Zero-Trust Locale)
        try {
            MasterKey masterKey = new MasterKey.Builder(getApplicationContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();

            SharedPreferences prefs = EncryptedSharedPreferences.create(
                    getApplicationContext(),
                    "secret_s4y_creds",
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );

            String user = prefs.getString("s4y_user", null);
            String pass = prefs.getString("s4y_pass", null);

            if (user == null || pass == null) return Result.success();

            // 2. Avvio WebView su Main Thread (necessario per Android)
            new Handler(Looper.getMainLooper()).post(() -> {
                WebView bw = new WebView(getApplicationContext());
                bw.getSettings().setJavaScriptEnabled(true);
                bw.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        // Qui iniettiamo lo script di login e controllo designazioni
                        // Se trova una nuova designazione -> invia Notifica Push Locale
                        Log.d("DireStatsWorker", "Pagina caricata in background: " + url);
                    }
                });
                bw.loadUrl("https://servizi.aia-figc.it/sinfonia4you/");
            });

        } catch (Exception e) {
            return Result.failure();
        }

        return Result.success();
    }

    private void sendNotification(String title, String text) {
        NotificationCompat.Builder builder = new NotificationCompat.Builder(getApplicationContext(), CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(text)
                .setPriority(NotificationCompat.PRIORITY_HIGH);

        NotificationManagerCompat notificationManager = NotificationManagerCompat.from(getApplicationContext());
        notificationManager.notify(1, builder.build());
    }
}
