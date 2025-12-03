import pandas as pd
import mysql.connector
from mysql.connector import Error
from datetime import datetime
import os

# --- CONFIGURACIÓN ---
CSV_PATH = r"C:\Users\lean_\OneDrive\Escritorio\Universidad\Sismo\env"

DB_CONFIG = {
    'host': 'localhost',
    'user': 'root',
    'password': '', 
    'database': 'volcano_monitoring'
}

def connect_db():
    try:
        return mysql.connector.connect(**DB_CONFIG)
    except Error as e:
        print(f"❌ Error conectando a BD: {e}")
        return None

def format_date_mysql(date_str):
    """Convierte 22/11/2025 (CSV) a 2025-11-22 (MySQL)"""
    try:
        return datetime.strptime(str(date_str), '%d/%m/%Y').strftime('%Y-%m-%d')
    except ValueError:
        return None 

def import_data():
    print("\n🔄 INICIANDO CARGA A BASE DE DATOS...")
    conn = connect_db()
    if not conn:
        return

    cursor = conn.cursor()

    # ==========================================
    # 1. IMPORTAR SISMOS (earthquakes.csv)
    # ==========================================
    sismo_file = os.path.join(CSV_PATH, "earthquakes.csv")
    if os.path.exists(sismo_file):
        print(f"🌍 Procesando historial: {sismo_file}")
        try:
            df = pd.read_csv(sismo_file, sep=';')
            cursor.execute("TRUNCATE TABLE earthquakes")
            
            query = """
            INSERT INTO earthquakes 
            (id, fecha_utc, hora_utc, profundidad, magnitud, epicentro, clasificacion, latitude, longitude, year)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """
            
            count = 0
            for _, row in df.iterrows():
                fecha_sql = format_date_mysql(row['fecha_utc'])
                lat = row.get('latitude', row.get('latitud', 0))
                lon = row.get('longitude', row.get('longitud', 0))

                val = (
                    row['id'], fecha_sql, row['hora_utc'], row['profundidad'],
                    row['magnitud'], row['epicentro'], row.get('clasificacion', 'N/A'),
                    lat, lon, row['year']
                )
                cursor.execute(query, val)
                count += 1
            conn.commit()
            print(f"✅ Historial sismos insertados: {count}")
        except Exception as e:
            print(f"❌ Error en historial sismos: {e}")

    # ==========================================
    # 2. IMPORTAR VOLCANES (volcanoes.csv)
    # ==========================================
    volcan_file = os.path.join(CSV_PATH, "volcanoes.csv")
    if os.path.exists(volcan_file):
        print(f"🌋 Procesando volcanes: {volcan_file}")
        try:
            df = pd.read_csv(volcan_file, sep=';')
            cursor.execute("TRUNCATE TABLE volcanoes")
            
            query = """
            INSERT INTO volcanoes 
            (id, volcan, region, nivel, alerta, resena, latitude, longitude)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """
            
            count = 0
            for _, row in df.iterrows():
                lat = row.get('latitude', row.get('latitud', 0))
                lon = row.get('longitude', row.get('longitud', 0))
                
                val = (
                    row['id'], row['volcan'], row['region'], row['nivel'],
                    row['alerta'], row['resena'], lat, lon
                )
                cursor.execute(query, val)
                count += 1
            conn.commit()
            print(f"✅ Volcanes insertados: {count}")
        except Exception as e:
            print(f"❌ Error en volcanes: {e}")

    # ==========================================
    # 3. IMPORTAR ÚLTIMO SISMO (ultimo_sismo.csv)
    # ==========================================
    ultimo_file = os.path.join(CSV_PATH, "ultimo_sismo.csv")
    if os.path.exists(ultimo_file):
        print(f"📢 Procesando último sismo: {ultimo_file}")
        try:
            df = pd.read_csv(ultimo_file, sep=';')
            
            # Borramos el registro anterior para tener siempre solo el último
            cursor.execute("TRUNCATE TABLE ultimo_sismo")
            
            query = """
            INSERT INTO ultimo_sismo 
            (id, fecha_local, hora_local, latitud, longitud, magnitud, profundidad, intensidad, referencia, epicentro, ubicacion)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """
            
            count = 0
            for _, row in df.iterrows():
                # Formatear fecha
                fecha_sql = format_date_mysql(row['fecha_local'])
                
                # Mapeo de coordenadas (prioridad latitud/longitud del CSV)
                lat = row.get('latitud', row.get('latitude', 0))
                lon = row.get('longitud', row.get('longitude', 0))

                val = (
                    row['id'],
                    fecha_sql,
                    row['hora_local'],
                    lat,
                    lon,
                    row['magnitud'],
                    row['profundidad'],
                    row.get('intensidad', 'N/A'),
                    row.get('referencia', ''),
                    row.get('epicentro', ''),
                    row.get('ubicacion', '')
                )
                cursor.execute(query, val)
                count += 1
                
            conn.commit()
            print(f"✅ Último sismo actualizado: {count}")
            
        except Exception as e:
            print(f"❌ Error en último sismo: {e}")
    else:
        print(f"⚠️ No existe: {ultimo_file}")

    cursor.close()
    conn.close()
    print("✨ Sincronización finalizada.")

if __name__ == "__main__":
    import_data()