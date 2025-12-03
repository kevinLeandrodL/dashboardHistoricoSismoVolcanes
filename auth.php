<?php
// auth.php - Backend Centralizado con Integración de Microservicio
// Versión Final: Login Blindado + Admin CRUD + Auditoría Externa

// 1. CONFIGURACIÓN DE CORS (Vital si usas localhost:3000)
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *'); // Permite peticiones desde puerto 3000
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');

// Manejo de preflight request de CORS
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

require_once 'config.php';
session_start();

// --- CONFIGURACIÓN DEL MICROSERVICIO ---
// Ajusta "Sismo" por el nombre real de tu carpeta en htdocs
define('MICROSERVICE_URL', 'http://localhost:8000/microservice_logger.php');

// --- FUNCIONES AUXILIARES ---

function sanitizeUserId($input) {
    return preg_replace('/[^a-zA-Z0-9]/', '', $input);
}

function isStrongPassword($password) {
    // Mínimo 8 car., 1 minúscula, 1 mayúscula, 1 número, 1 símbolo
    return preg_match('/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/', $password);
}

// --- FUNCIÓN DE COMUNICACIÓN CON MICROSERVICIO (CURL) ---
function auditarEvento($usuario, $accion, $detalles = '') {
    $datos = [
        'user'    => $usuario,
        'action'  => $accion,
        'details' => $detalles
    ];

    $ch = curl_init(MICROSERVICE_URL);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($datos));
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 1); // No bloquear el sistema principal
    curl_exec($ch);
    curl_close($ch);
}

// --- LÓGICA PRINCIPAL ---

try {
    $pdo = getDBConnection();
    
    // Leer entrada
    $input = json_decode(file_get_contents('php://input'), true);
    $action = $input['action'] ?? '';

    // =========================================================
    // 1. LOGIN (Con Auditoría y Bloqueo)
    // =========================================================
    if ($action === 'login') {
        $user_id = sanitizeUserId($input['user_id']);
        $password = $input['password'];

        $stmt = $pdo->prepare("SELECT * FROM users WHERE username = ?");
        $stmt->execute([$user_id]);
        $user = $stmt->fetch();

        if ($user) {
            // A) Verificar Bloqueo Temporal
            if ($user['lockout_time']) {
                $lockout = new DateTime($user['lockout_time']);
                $now = new DateTime();
                
                if ($now < $lockout) {
                    $diff = $now->diff($lockout);
                    // MICROSERVICIO: Registrar intento en cuenta bloqueada
                    auditarEvento($user_id, 'LOGIN_BLOQUEADO', "Intento durante bloqueo ($diff->s seg restantes)");
                    throw new Exception("Cuenta bloqueada. Espere {$diff->s} segundos.");
                } else {
                    $pdo->prepare("UPDATE users SET failed_attempts = 0, lockout_time = NULL WHERE id = ?")->execute([$user['id']]);
                }
            }

            // B) Verificar Contraseña
            if (password_verify($password, $user['password_hash'])) {
                session_regenerate_id(true);
                
                $_SESSION['user_id'] = $user['id'];
                $_SESSION['username'] = $user['username'];
                $_SESSION['role'] = $user['role'];

                $pdo->prepare("UPDATE users SET failed_attempts = 0, lockout_time = NULL, last_login = NOW() WHERE id = ?")->execute([$user['id']]);

                // MICROSERVICIO: Registrar éxito
                auditarEvento($user['username'], 'LOGIN_EXITOSO', 'Acceso correcto al sistema');

                echo json_encode([
                    'success' => true, 
                    'role' => $user['role'], 
                    'message' => 'Bienvenido.'
                ]);
            } else {
                // C) Contraseña Incorrecta
                $attempts = $user['failed_attempts'] + 1;
                $sql = "UPDATE users SET failed_attempts = ?";
                $msg = "Contraseña incorrecta.";

                if ($attempts >= 5) {
                    $sql .= ", lockout_time = DATE_ADD(NOW(), INTERVAL 30 SECOND)";
                    $msg = "Exceso de intentos. Bloqueado 30s.";
                    // MICROSERVICIO: Registrar bloqueo
                    auditarEvento($user_id, 'CUENTA_BLOQUEADA', "Usuario superó 5 intentos fallidos");
                } else {
                    // MICROSERVICIO: Registrar fallo
                    auditarEvento($user_id, 'LOGIN_FALLIDO', "Contraseña incorrecta (Intento $attempts/5)");
                }

                $sql .= " WHERE id = ?";
                $pdo->prepare($sql)->execute([$attempts, $user['id']]);

                throw new Exception($msg);
            }
        } else {
            // Usuario no existe
            auditarEvento($user_id, 'LOGIN_DESCONOCIDO', 'Intento de acceso con usuario inexistente');
            throw new Exception("Credenciales incorrectas.");
        }
    }

    // =========================================================
    // 2. REGISTRO
    // =========================================================
    elseif ($action === 'register') {
        $user_id = sanitizeUserId($input['user_id']);
        $email = filter_var($input['email'], FILTER_SANITIZE_EMAIL);
        $password = $input['password'];

        if (strlen($user_id) < 4) throw new Exception("ID muy corto (mínimo 4).");
        if (!str_ends_with($email, '@gmail.com')) throw new Exception("Solo correos Gmail.");
        if (!isStrongPassword($password)) throw new Exception("Contraseña insegura.");

        $stmt = $pdo->prepare("SELECT id FROM users WHERE username = ? OR email = ?");
        $stmt->execute([$user_id, $email]);
        if ($stmt->rowCount() > 0) throw new Exception("Usuario o correo ya existen.");

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $insert = $pdo->prepare("INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'user')");
        
        if ($insert->execute([$user_id, $email, $hash])) {
            // MICROSERVICIO
            auditarEvento($user_id, 'REGISTRO_NUEVO', "Nuevo usuario creado con email $email");
            echo json_encode(['success' => true, 'message' => 'Registrado con éxito.']);
        } else {
            throw new Exception("Error DB.");
        }
    }

    // =========================================================
    // 3. CHECK SESSION
    // =========================================================
    elseif ($action === 'check_session') {
        if (isset($_SESSION['user_id'])) {
            echo json_encode(['success' => true, 'username' => $_SESSION['username'], 'role' => $_SESSION['role']]);
        } else {
            echo json_encode(['success' => false]);
        }
    }

    // =========================================================
    // 4. LOGOUT
    // =========================================================
    elseif ($action === 'logout') {
        if(isset($_SESSION['username'])) {
            auditarEvento($_SESSION['username'], 'LOGOUT', 'Cierre de sesión manual');
        }
        session_unset();
        session_destroy();
        echo json_encode(['success' => true]);
    }

    // =========================================================
    // 5. ADMIN: LISTAR
    // =========================================================
    elseif ($action === 'list_users') {
        if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') throw new Exception("Acceso Denegado.");
        
        $users = $pdo->query("SELECT id, username, email, role, created_at, last_login, failed_attempts, password_hash FROM users")->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode(['success' => true, 'data' => $users]);
    }

    // =========================================================
    // 6. ADMIN: EDITAR
    // =========================================================
    elseif ($action === 'edit_user') {
        if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') throw new Exception("Acceso Denegado.");

        $uid = $input['id'];
        $email = $input['email'];
        $new_pass = $input['new_password'] ?? null;
        $params = [$email];
        $sql = "UPDATE users SET email = ?";

        if (!empty($new_pass)) {
            if (!isStrongPassword($new_pass)) throw new Exception("La nueva contraseña no es segura.");
            $sql .= ", password_hash = ?";
            $params[] = password_hash($new_pass, PASSWORD_DEFAULT);
            // MICROSERVICIO
            auditarEvento($_SESSION['username'], 'ADMIN_RESET_PASS', "Cambio de clave al usuario ID: $uid");
        } else {
            // MICROSERVICIO
            auditarEvento($_SESSION['username'], 'ADMIN_EDIT_USER', "Edición de email al usuario ID: $uid");
        }

        $sql .= " WHERE id = ?";
        $params[] = $uid;

        $pdo->prepare($sql)->execute($params);
        echo json_encode(['success' => true, 'message' => 'Actualizado.']);
    }

    // =========================================================
    // 7. ADMIN: ELIMINAR
    // =========================================================
    elseif ($action === 'delete_user') {
        if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') throw new Exception("Acceso Denegado.");

        $id = $input['id'];
        if ($id == $_SESSION['user_id']) throw new Exception("No puedes borrar tu propia cuenta.");

        if ($pdo->prepare("DELETE FROM users WHERE id = ?")->execute([$id])) {
            // MICROSERVICIO
            auditarEvento($_SESSION['username'], 'ADMIN_DELETE_USER', "Usuario ID: $id eliminado permanentemente");
            echo json_encode(['success' => true, 'message' => 'Eliminado.']);
        } else {
            throw new Exception("Error al eliminar.");
        }
    }

    else {
        throw new Exception("Acción inválida.");
    }

} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
}
?>