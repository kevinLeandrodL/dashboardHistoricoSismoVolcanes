<?php
// fix_login.php - Reparar acceso de administrador
require_once 'config.php';

try {
    $pdo = getDBConnection();

    // 1. Datos Credenciales
    $user = "admin";
    $pass = "password123@";
    $email = "admin@gmail.com";

    // 2. Generar el Hash correcto
    $hash = password_hash($pass, PASSWORD_DEFAULT);

    echo "<h3>Intentando reparar usuario 'admin'...</h3>";

    // 3. Verificar si existe primero
    $stmt = $pdo->prepare("SELECT id FROM users WHERE username = ?");
    $stmt->execute([$user]);
    $exists = $stmt->fetch();

    if ($exists) {
        // --- ACTUALIZAR Y DESBLOQUEAR ---
        $sql = "UPDATE users SET 
                password_hash = ?, 
                email = ?,
                role = 'admin',
                failed_attempts = 0,    -- Importante: Resetea el bloqueo
                lockout_time = NULL     -- Importante: Quita el tiempo de espera
                WHERE username = ?";
        $update = $pdo->prepare($sql);
        $update->execute([$hash, $email, $user]);
        echo "<p style='color:green'>✅ Usuario <b>admin</b> ACTUALIZADO y DESBLOQUEADO.</p>";
    } else {
        // --- CREAR NUEVO ---
        $sql = "INSERT INTO users (username, email, password_hash, role, failed_attempts, lockout_time) 
                VALUES (?, ?, ?, 'admin', 0, NULL)";
        $insert = $pdo->prepare($sql);
        $insert->execute([$user, $email, $hash]);
        echo "<p style='color:blue'>✨ Usuario <b>admin</b> CREADO exitosamente.</p>";
    }

    echo "<hr>";
    echo "<strong>Prueba ingresar ahora con:</strong><br>";
    echo "Usuario: <code>admin</code><br>";
    echo "Contraseña: <code>password123@</code>";

} catch (Exception $e) {
    echo "<h3 style='color:red'>Error:</h3> " . $e->getMessage();
}
?>