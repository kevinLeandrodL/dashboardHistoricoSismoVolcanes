<?php
// microservice_logger.php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *'); // Importante para pruebas locales

// 1. Validar método POST
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Metodo no permitido']);
    exit;
}

// 2. Recibir datos
$input = file_get_contents('php://input');
$data = json_decode($input, true);

if (!$data) {
    echo json_encode(['status' => 'error', 'message' => 'JSON invalido o vacio']);
    exit;
}

// 3. Preparar registro
$logEntry = [
    'id'        => uniqid(),
    'timestamp' => date('Y-m-d H:i:s'),
    'user'      => $data['user'] ?? 'Anonimo',
    'action'    => $data['action'] ?? 'N/A',
    'details'   => $data['details'] ?? '',
    'ip'        => $_SERVER['REMOTE_ADDR']
];

// 4. DEFINIR RUTA ABSOLUTA (La corrección clave)
// Esto obliga a guardar el archivo en la misma carpeta donde está este script php
$file = __DIR__ . '/microservice_storage.json';

// 5. Leer y Guardar
try {
    $currentData = file_exists($file) ? json_decode(file_get_contents($file), true) : [];
    if (!is_array($currentData)) $currentData = []; // Prevenir errores si el archivo se corrompe
    
    $currentData[] = $logEntry;
    
    // Intentar escribir
    if (file_put_contents($file, json_encode($currentData, JSON_PRETTY_PRINT))) {
        echo json_encode(['status' => 'guardado', 'file_path' => $file]);
    } else {
        // Si falla (permisos), devolver error visible
        echo json_encode(['status' => 'error', 'message' => 'No se pudo escribir el archivo. Revise permisos de carpeta.']);
    }
} catch (Exception $e) {
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
?>