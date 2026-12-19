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
        "--add-opens=javafx.graphics/javafx.scene=ALL-UNNAMED",
        "--add-opens=javafx.controls/javafx.scene.control=ALL-UNNAMED",
        "--add-opens=javafx.controls/com.sun.javafx.scene.control.behavior=ALL-UNNAMED",
        "--add-opens=javafx.controls/com.sun.javafx.scene.control=ALL-UNNAMED",
        "--add-opens=javafx.base/com.sun.javafx.binding=ALL-UNNAMED",
        "--add-opens=javafx.graphics/com.sun.javafx.stage=ALL-UNNAMED"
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

    // Testing
    testImplementation(platform("org.junit:junit-bom:$junitVersion"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.release.set(21)
}

tasks.test {
    useJUnitPlatform()
}

tasks.jar {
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

tasks.register<Exec>("packageWindowsExe") {
    group = "distribution"
    description = "Builds a Windows EXE installer using jpackage (run on Windows x64 with JDK 21 and WiX Toolset)."
    dependsOn(copyAppLibs)

    val outputDir = layout.buildDirectory.dir("jpackage/output").get().asFile
    val inputDir = layout.buildDirectory.dir("jpackage/input").get().asFile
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
        "--app-version", komaVersion,
        "--vendor", "KOMA Launcher",
        "--description", "Professional Minecraft Launcher for Windows",
        "--input", inputDir.absolutePath,
        "--dest", outputDir.absolutePath,
        "--main-jar", jarName,
        "--main-class", "com.koma.launcher.Main",
        "--win-dir-chooser",
        "--win-menu",
        "--win-shortcut",
        "--java-options", "-Dfile.encoding=UTF-8",
        "--java-options", "-XX:+UseG1GC"
    )
}
