package app.penny.tracker;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "BackupFolder")
public class BackupFolderPlugin extends Plugin {
    private static final String PREFS = "penny_backup_folder";
    private static final String TREE_URI = "tree_uri";
    private static final String MIME_JSON = "application/json";
    private static final String BACKUP_FOLDER_ID = "primary:Penny";
    private static final String DOCUMENTS_AUTHORITY =
        "com.android.externalstorage.documents";
    private static final String BACKUP_LOCATION = "/storage/emulated/0/Penny";

    @PluginMethod
    public void chooseDocumentsFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Uri initialUri = DocumentsContract.buildDocumentUri(
                DOCUMENTS_AUTHORITY,
                BACKUP_FOLDER_ID
            );
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
        }
        startActivityForResult(call, intent, "handleDocumentsFolderResult");
    }

    @ActivityCallback
    private void handleDocumentsFolderResult(
        PluginCall call,
        ActivityResult result
    ) {
        if (call == null) return;
        if (
            result == null
                || result.getResultCode() != Activity.RESULT_OK
                || result.getData() == null
                || result.getData().getData() == null
        ) {
            JSObject response = new JSObject();
            response.put("cancelled", true);
            call.resolve(response);
            return;
        }

        Uri treeUri = result.getData().getData();
        if (
            !DOCUMENTS_AUTHORITY.equals(treeUri.getAuthority())
                || !BACKUP_FOLDER_ID.equals(
                    normalizeDocumentId(
                        DocumentsContract.getTreeDocumentId(treeUri)
                    )
                )
        ) {
            call.reject(
                "Select the Penny folder in internal storage; if it is missing, create the Penny folder in Files and retry."
            );
            return;
        }

        int flags = result.getData().getFlags()
            & (Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if (
            (flags & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0
                || (flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0
        ) {
            call.reject("Documents read and write access was not granted.");
            return;
        }

        try {
            getContext()
                .getContentResolver()
                .takePersistableUriPermission(treeUri, flags);
            preferences().edit().putString(TREE_URI, treeUri.toString()).apply();
            call.resolve(folderStatus(true));
        } catch (Exception error) {
            call.reject(
                "Could not access the Penny folder in internal storage: " +
                    error.getMessage()
            );
        }
    }

    @PluginMethod
    public void getDocumentsFolder(PluginCall call) {
        try {
            Uri treeUri = savedTreeUri();
            boolean available =
                treeUri != null
                    && BACKUP_FOLDER_ID.equals(
                        normalizeDocumentId(
                            DocumentsContract.getTreeDocumentId(treeUri)
                        )
                    )
                    && hasPersistedAccess(treeUri);
            call.resolve(folderStatus(available));
        } catch (Exception error) {
            call.reject(
                "Could not access the Penny folder in internal storage: " +
                    error.getMessage()
            );
        }
    }

    @PluginMethod
    public void writeBackup(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        if (!isSafeBackupName(name) || data == null) {
            call.reject("A valid backup filename and contents are required.");
            return;
        }

        try {
            Uri treeUri = requireTreeUri();
            Uri folderUri = backupFolderUri(treeUri);
            Uri fileUri = DocumentsContract.createDocument(
                getContext().getContentResolver(),
                folderUri,
                MIME_JSON,
                name
            );
            if (fileUri == null) {
                throw new IllegalStateException("The backup file was not created.");
            }
            try (
                OutputStream stream = getContext()
                    .getContentResolver()
                    .openOutputStream(fileUri, "w")
            ) {
                if (stream == null) {
                    throw new IllegalStateException(
                        "Could not open the backup file for writing."
                    );
                }
                stream.write(data.getBytes(StandardCharsets.UTF_8));
                stream.flush();
            }

            JSObject response = new JSObject();
            response.put("uri", fileUri.toString());
            response.put("name", name);
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Could not write public backup: " + error.getMessage());
        }
    }

    @PluginMethod
    public void listBackups(PluginCall call) {
        try {
            Uri treeUri = requireTreeUri();
            String folderId = BACKUP_FOLDER_ID;
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri,
                folderId
            );
            JSArray files = new JSArray();
            try (
                Cursor cursor = getContext()
                    .getContentResolver()
                    .query(
                        childrenUri,
                        new String[] {
                            Document.COLUMN_DISPLAY_NAME,
                            Document.COLUMN_MIME_TYPE,
                        },
                        null,
                        null,
                        null
                    )
            ) {
                if (cursor == null) {
                    throw new IllegalStateException(
                        "Could not list the Penny folder in internal storage."
                    );
                }
                int nameColumn = cursor.getColumnIndexOrThrow(
                    Document.COLUMN_DISPLAY_NAME
                );
                int typeColumn = cursor.getColumnIndexOrThrow(
                    Document.COLUMN_MIME_TYPE
                );
                while (cursor.moveToNext()) {
                    if (
                        !Document.MIME_TYPE_DIR.equals(
                            cursor.getString(typeColumn)
                        )
                    ) {
                        files.put(cursor.getString(nameColumn));
                    }
                }
            }

            JSObject response = new JSObject();
            response.put("files", files);
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Could not list public backups: " + error.getMessage());
        }
    }

    @PluginMethod
    public void readBackup(PluginCall call) {
        String name = call.getString("name");
        if (!isSafeBackupName(name)) {
            call.reject("A valid backup filename is required.");
            return;
        }

        try {
            Uri treeUri = requireTreeUri();
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri,
                BACKUP_FOLDER_ID
            );
            Uri fileUri = findChild(treeUri, childrenUri, name, MIME_JSON);
            if (fileUri == null) {
                throw new IllegalStateException("The selected backup is no longer available.");
            }
            try (
                InputStream input = getContext()
                    .getContentResolver()
                    .openInputStream(fileUri);
                ByteArrayOutputStream output = new ByteArrayOutputStream()
            ) {
                if (input == null) {
                    throw new IllegalStateException("Could not open the selected backup.");
                }
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                }
                JSObject response = new JSObject();
                response.put(
                    "data",
                    new String(output.toByteArray(), StandardCharsets.UTF_8)
                );
                call.resolve(response);
            }
        } catch (Exception error) {
            call.reject("Could not read public backup: " + error.getMessage());
        }
    }

    @PluginMethod
    public void deleteBackup(PluginCall call) {
        String name = call.getString("name");
        if (!isSafeBackupName(name)) {
            call.reject("A valid backup filename is required.");
            return;
        }

        try {
            Uri treeUri = requireTreeUri();
            String folderId = BACKUP_FOLDER_ID;
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri,
                folderId
            );
            Uri fileUri = findChild(treeUri, childrenUri, name, MIME_JSON);
            if (fileUri != null) {
                DocumentsContract.deleteDocument(
                    getContext().getContentResolver(),
                    fileUri
                );
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not delete public backup: " + error.getMessage());
        }
    }

    private Uri backupFolderUri(Uri treeUri) {
        return DocumentsContract.buildDocumentUriUsingTree(
            treeUri,
            BACKUP_FOLDER_ID
        );
    }

    private Uri findChild(
        Uri treeUri,
        Uri childrenUri,
        String name,
        String mimeType
    ) throws Exception {
        try (
            Cursor cursor = getContext()
                .getContentResolver()
                .query(
                    childrenUri,
                    new String[] {
                        Document.COLUMN_DOCUMENT_ID,
                        Document.COLUMN_DISPLAY_NAME,
                        Document.COLUMN_MIME_TYPE,
                    },
                    null,
                    null,
                    null
                )
        ) {
            if (cursor == null) {
                throw new IllegalStateException(
                    "Could not inspect the Documents folder."
                );
            }
            int idColumn = cursor.getColumnIndexOrThrow(
                Document.COLUMN_DOCUMENT_ID
            );
            int nameColumn = cursor.getColumnIndexOrThrow(
                Document.COLUMN_DISPLAY_NAME
            );
            int typeColumn = cursor.getColumnIndexOrThrow(
                Document.COLUMN_MIME_TYPE
            );
            while (cursor.moveToNext()) {
                if (
                    name.equals(cursor.getString(nameColumn))
                        && mimeType.equals(cursor.getString(typeColumn))
                ) {
                    return DocumentsContract.buildDocumentUriUsingTree(
                        treeUri,
                        cursor.getString(idColumn)
                    );
                }
            }
        }
        return null;
    }

    private Uri requireTreeUri() {
        Uri treeUri = savedTreeUri();
        if (
            treeUri == null
                || !BACKUP_FOLDER_ID.equals(
                    normalizeDocumentId(
                        DocumentsContract.getTreeDocumentId(treeUri)
                    )
                )
                || !hasPersistedAccess(treeUri)
        ) {
            preferences().edit().remove(TREE_URI).apply();
            throw new IllegalStateException(
                "Allow access to the Penny folder in internal storage to save backups."
            );
        }
        return treeUri;
    }

    private boolean hasPersistedAccess(Uri treeUri) {
        for (android.content.UriPermission permission : getContext()
            .getContentResolver()
            .getPersistedUriPermissions()) {
            if (
                treeUri.equals(permission.getUri())
                    && permission.isReadPermission()
                    && permission.isWritePermission()
            ) {
                return true;
            }
        }
        return false;
    }

    private Uri savedTreeUri() {
        String value = preferences().getString(TREE_URI, null);
        return value == null ? null : Uri.parse(value);
    }

    private SharedPreferences preferences() {
        return getContext()
            .getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE);
    }

    private JSObject folderStatus(boolean available) {
        JSObject response = new JSObject();
        response.put("configured", available);
        if (available) response.put("location", BACKUP_LOCATION);
        return response;
    }

    private static String normalizeDocumentId(String documentId) {
        while (documentId.endsWith("/")) {
            documentId = documentId.substring(0, documentId.length() - 1);
        }
        return documentId;
    }

    private static boolean isSafeBackupName(String name) {
        return name != null
            && name.matches("[A-Za-z0-9._-]+\\.json");
    }
}
