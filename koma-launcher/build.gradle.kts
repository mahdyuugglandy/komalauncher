import org.gradle.internal.os.OperatingSystem

plugins {
    java
    application
    id("org.openjfx.javafxplugin") version "0.1.0"
}

val komaVersion: String by project
val javafxVersion: String by project
val jacksonVersion: String by project
val sqliteVersion: String by project
val slf4jVersion: String by project
val logbackVersion: String by project
val controlsfxVersion: String by project
val junitVersion: String by project

group = "com.koma.launcher"
version = komaVersion

val jpackageAppVersion: String = komaVersion
    .trim()
    .removePrefix("v")
    .removePrefix("V")
    .substringBefore("-")
    .substringBefore("+")
    .split(".")
    .filter { it.all(Char::isDigit) && it.isNotEmpty() }
    .take(3)
    .let { parts ->
        when (parts.size) {
            0 -> "1.0.0"
            1 -> "${parts[0]}.0.0"
            2 -> "${parts[0]}.${parts[1]}.0"
            else -> parts.joinToString(".")
        }
    }

repositories {
    mavenCentral()
}

java {
    toolchain {
        languageVersion.set(JavaLanguageVersion.of(21))
    }
}

javafx {
    version = javafxVersion
    modules = listOf(
        "javafx.controls",
        "javafx.fxml",
        "javafx.graphics",
        "javafx.swing",
        "javafx.web"
    )
}

application {
    mainClass.set("com.koma.launcher.Main")
    applicationDefaultJvmArgs = listOf(
        "-Dfile.encoding=UTF-8",
        "-XX:+UseG1GC",
        "-XX:MaxGCPauseMillis=20",
        "-Dprism.order=d3d,sw",
        "-Dprism.vsync=true",
        "-Dprism.lcdtext=true",
        "--add-opens=javafx.graphics/javafx.scene=ALL-UNNAMED",
        "--add-opens=javafx.controls/javafx.scene.control=ALL-UNNAMED",
        "--add-opens=javafx.controls/com.sun.javafx.scene.control.behavior=ALL-UNNAMED",
        "--add-opens=javafx.controls/com.sun.javafx.scene.control=ALL-UNNAMED",
        "--add-opens=javafx.base/com.sun.javafx.binding=ALL-UNNAMED",
        "--add-opens=javafx.graphics/com.sun.javafx.stage=ALL-UNNAMED",
        "--add-opens=javafx.web/javafx.scene.web=ALL-UNNAMED"
    )
}

dependencies {
    // JSON Processing
    implementation("com.fasterxml.jackson.core:jackson-databind:$jacksonVersion")
    implementation("com.fasterxml.jackson.datatype:jackson-datatype-jsr310:$jacksonVersion")

    // SQLite Persistence
    implementation("org.xerial:sqlite-jdbc:$sqliteVersion")

    // Logging
    implementation("org.slf4j:slf4j-api:$slf4jVersion")
    implementation("ch.qos.logback:logback-classic:$logbackVersion")

    // UI Controls
    implementation("org.controlsfx:controlsfx:$controlsfxVersion")

    // Native WebP decoding (converts .webp capes to PNG for JavaFX WebView & in-game mods)
    implementation("com.github.usefulness:webp-imageio:0.10.0")

    // Testing
    testImplementation(platform("org.junit:junit-bom:$junitVersion"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

// Optional React production rebuild when passing -PbuildWeb=true (requires Node.js/npm)
val reactProjectDir = layout.projectDirectory.dir("..").asFile
val reactDistDir = File(reactProjectDir, "dist")
val packagedWebDir = layout.projectDirectory.dir("src/main/resources/web").asFile

val buildReactFrontend by tasks.registering(Exec::class) {
    group = "web"
    description = "Runs npm run build in the React root (only when -PbuildWeb=true is supplied)."
    onlyIf { project.hasProperty("buildWeb") }
    workingDir = reactProjectDir
    if (OperatingSystem.current().isWindows) {
        commandLine("cmd", "/c", "npm", "run", "build")
    } else {
        commandLine("npm", "run", "build")
    }
}

val syncReactDist by tasks.registering(Copy::class) {
    group = "web"
    description = "Copies ../dist into src/main/resources/web when available (pre-bundled fallback works without Node.js)."
    dependsOn(buildReactFrontend)
    onlyIf { File(reactDistDir, "index.html").isFile }
    from(reactDistDir)
    into(packagedWebDir)
}

tasks.processResources {
    dependsOn(syncReactDist)
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.release.set(21)
}

tasks.test {
    useJUnitPlatform()
}

tasks.jar {
    archiveFileName.set("koma-launcher-app.jar")
    manifest {
        attributes(
            "Main-Class" to "com.koma.launcher.Main",
            "Implementation-Title" to "KOMA Launcher",
            "Implementation-Version" to project.version
        )
    }
}

val copyAppLibs by tasks.registering(Copy::class) {
    dependsOn(tasks.jar)
    from(configurations.runtimeClasspath)
    from(tasks.jar.get().archiveFile)
    into(layout.buildDirectory.dir("jpackage/input"))
}

tasks.register<Exec>("packageWindowsAppImage") {
    group = "distribution"
    description = "Builds a standalone portable Windows app folder with KOMA Launcher.exe and bundled JDK 21 (no WiX required)."
    dependsOn(copyAppLibs)

    val outputDir = layout.buildDirectory.dir("jpackage/app-image").get().asFile
    val inputDir = layout.buildDirectory.dir("jpackage/input").get().asFile
    val iconFile = layout.projectDirectory.file("installer/koma-icon.ico").asFile
    val jarName = tasks.jar.get().archiveFileName.get()

    doFirst {
        if (!OperatingSystem.current().isWindows) {
            throw GradleException("packageWindowsAppImage must be executed on Windows 10/11 x64.")
        }
        outputDir.mkdirs()
    }

    commandLine(
        "jpackage",
        "--type", "app-image",
        "--name", "KOMA Launcher",
        "--app-version", jpackageAppVersion,
        "--vendor", "KOMA Launcher",
        "--description", "KOMA Minecraft Launcher",
        "--icon", iconFile.absolutePath,
        "--input", inputDir.absolutePath,
        "--dest", outputDir.absolutePath,
        "--main-jar", jarName,
        "--main-class", "com.koma.launcher.Main",
        "--java-options", "-Dfile.encoding=UTF-8",
        "--java-options", "-XX:+UseG1GC",
        "--java-options", "-XX:MaxGCPauseMillis=20",
        "--java-options", "-Dprism.order=d3d,sw",
        "--java-options", "-Dprism.vsync=true",
        "--java-options", "-Dprism.lcdtext=true",
        "--java-options", "--add-opens=javafx.graphics/javafx.scene=ALL-UNNAMED",
        "--java-options", "--add-opens=javafx.web/javafx.scene.web=ALL-UNNAMED"
    )
}

tasks.register<Exec>("packageWindowsExe") {
    group = "distribution"
    description = "Builds a Windows EXE installer using jpackage (requires Windows x64, JDK 21, and WiX Toolset)."
    dependsOn(copyAppLibs)

    val outputDir = layout.buildDirectory.dir("jpackage/output").get().asFile
    val inputDir = layout.buildDirectory.dir("jpackage/input").get().asFile
    val iconFile = layout.projectDirectory.file("installer/koma-icon.ico").asFile
    val jarName = tasks.jar.get().archiveFileName.get()

    doFirst {
        if (!OperatingSystem.current().isWindows) {
            throw GradleException("packageWindowsExe must be executed on Windows 10/11 x64.")
        }
        outputDir.mkdirs()
    }

    commandLine(
        "jpackage",
        "--type", "exe",
        "--name", "KOMA Launcher",
        "--app-version", jpackageAppVersion,
        "--vendor", "KOMA Launcher",
        "--description", "KOMA Minecraft Launcher",
        "--icon", iconFile.absolutePath,
        "--input", inputDir.absolutePath,
        "--dest", outputDir.absolutePath,
        "--main-jar", jarName,
        "--main-class", "com.koma.launcher.Main",
        "--win-dir-chooser",
        "--win-menu",
        "--win-shortcut",
        "--java-options", "-Dfile.encoding=UTF-8",
        "--java-options", "-XX:+UseG1GC",
        "--java-options", "-XX:MaxGCPauseMillis=20",
        "--java-options", "-Dprism.order=d3d,sw",
        "--java-options", "-Dprism.vsync=true",
        "--java-options", "-Dprism.lcdtext=true",
        "--java-options", "--add-opens=javafx.graphics/javafx.scene=ALL-UNNAMED",
        "--java-options", "--add-opens=javafx.web/javafx.scene.web=ALL-UNNAMED"
    )
}
