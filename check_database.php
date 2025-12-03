<?php
// check_database.php - Verificar conexión a la base de datos

// Incluir configuración con ruta corregida
require_once __DIR__ . '/config.php';

header('Content-Type: application/json');

try {
    $result = verifyDatabase();
    
    if ($result['success']) {
        echo json_encode([
            'success' => true,
            'message' => $result['message'],
            'data' => $result['data'],
            'database_config' => [
                'host' => DB_HOST,
                'database' => DB_NAME,
                'user' => DB_USER,
                'password_set' => !empty(DB_PASS)
            ]
        ], JSON_PRETTY_PRINT);
    } else {
        echo json_encode([
            'success' => false,
            'message' => $result['message'],
            'database_config' => [
                'host' => DB_HOST,
                'database' => DB_NAME,
                'user' => DB_USER,
                'password_set' => !empty(DB_PASS)
            ]
        ], JSON_PRETTY_PRINT);
    }
} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'message' => 'Error: ' . $e->getMessage(),
        'database_config' => [
            'host' => DB_HOST,
            'database' => DB_NAME,
            'user' => DB_USER,
            'password_set' => !empty(DB_PASS)
        ]
    ], JSON_PRETTY_PRINT);
}
?>