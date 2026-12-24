package app.kassir.securestore

import android.app.Activity
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@InvokeArg
class TokenArgs {
    lateinit var token: String
}

@TauriPlugin
class SecureStorePlugin(private val activity: Activity) : Plugin(activity) {
    companion object {
        private const val KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "kassir.sync.token.v1"
        private const val PREFS = "kassir_secure_store"
        private const val PREF_KEY = "sync_token"
        private const val GCM_TAG_BITS = 128
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
    }

    private fun prefs() =
        activity.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        val existing = try {
            keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
        } catch (_: Exception) {
            keyStore.deleteEntry(KEY_ALIAS)
            null
        }
        if (existing != null) {
            return existing.secretKey
        }

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    @Command
    fun getToken(invoke: Invoke) {
        try {
            val stored = prefs().getString(PREF_KEY, null)
            if (stored == null) {
                invoke.resolve(JSObject())
                return
            }

            val parts = stored.split(":", limit = 2)
            if (parts.size != 2) {
                invoke.reject("Stored token is corrupt")
                return
            }
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val ciphertext = Base64.decode(parts[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
            val token = String(cipher.doFinal(ciphertext), Charsets.UTF_8)
            val result = JSObject()
            result.put("token", token)
            invoke.resolve(result)
        } catch (ex: Exception) {
            invoke.reject(ex.message ?: "Failed to read secure storage")
        }
    }

    @Command
    fun setToken(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(TokenArgs::class.java)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
            val iv = cipher.iv
            val ciphertext = cipher.doFinal(args.token.toByteArray(Charsets.UTF_8))
            val encoded = Base64.encodeToString(iv, Base64.NO_WRAP) +
                ":" +
                Base64.encodeToString(ciphertext, Base64.NO_WRAP)
            if (!prefs().edit().putString(PREF_KEY, encoded).commit()) {
                invoke.reject("Failed to persist secure storage")
                return
            }
            invoke.resolve(JSObject())
        } catch (ex: Exception) {
            invoke.reject(ex.message ?: "Failed to write secure storage")
        }
    }

    @Command
    fun deleteToken(invoke: Invoke) {
        try {
            prefs().edit().remove(PREF_KEY).commit()
            invoke.resolve(JSObject())
        } catch (ex: Exception) {
            invoke.reject(ex.message ?: "Failed to delete secure storage")
        }
    }
}
