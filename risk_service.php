<?php
// risk_service.php
header('Content-Type: application/json');

// --- 1. CABECERAS CORS (Para que funcione desde puerto 3000) ---
header('Access-Control-Allow-Origin: *'); 
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// --- 2. MANEJAR PRE-FLIGHT (Petición de prueba del navegador) ---
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// --- 3. VALIDAR MÉTODO POST ---
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Metodo no permitido']);
    exit;
}

// --- 4. PROCESAR DATOS ---
$input = file_get_contents('php://input');
$data = json_decode($input, true);

if (!isset($data['magnitud'])) {
    http_response_code(400);
    echo json_encode(['error' => 'Falta magnitud']);
    exit;
}

$mag = floatval($data['magnitud']);
$nivel = 'VERDE';
$msg = 'Sin riesgo.';
$hex = '#2ecc71';

// Lógica
if ($mag >= 7.0) { $nivel = 'ROJO'; $msg = 'Sismo Destructivo.'; $hex = '#e74c3c'; }
elseif ($mag >= 5.5) { $nivel = 'NARANJA'; $msg = 'Sismo Fuerte.'; $hex = '#e67e22'; }
elseif ($mag >= 4.5) { $nivel = 'AMARILLO'; $msg = 'Sismo Moderado.'; $hex = '#f1c40f'; }

echo json_encode([
    'servicio' => 'Microservicio Riesgo',
    'evaluacion' => [
        'nivel_alerta' => $nivel,
        'color_hex' => $hex,
        'descripcion' => $msg
    ]
]);
?>