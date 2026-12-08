# Capacitor core & plugins — preserve runtime-reflected annotations, bridges, and JS interfaces
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.annotation.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Preserve Folion MainActivity, lighting sweep animator property, and native splash JS bridge
-keep class app.folionz.android.MainActivity { *; }
-keep class app.folionz.android.MainActivity$NativeSplashBridge { *; }
-keep class app.folionz.android.MainActivity$LogoLightingSweepView { *; }

# Apache Cordova compatibility classes bundled by Capacitor
-keep class org.apache.cordova.** { *; }
-dontwarn org.apache.cordova.**
