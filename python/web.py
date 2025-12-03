import requests
import pandas as pd
import json
from datetime import datetime, timedelta
import matplotlib.pyplot as plt
import seaborn as sns
import numpy as np

class IGPDataExtractor:
    """Extractor optimizado para datos del IGP"""
    
    def __init__(self):
        self.wfs_url = "https://ide.igp.gob.pe/geoserver/wfs"
        self.headers = {
            'User-Agent': 'IGP Research Client - Academic Use',
            'Accept': 'application/json'
        }
        
        # Capas prioritarias identificadas del descubrimiento
        self.priority_layers = {
            # DATOS SÍSMICOS POR AÑO (¡ORO PARA INVESTIGACIÓN!)
            'sismos_2024': 'CTS_sismoinstrumental:sismos2024',
            'sismos_2023': 'CTS_sismoinstrumental:sismos2023',
            'sismos_2022': 'CTS_sismoinstrumental:sismos2022',
            'sismos_2021': 'CTS_sismoinstrumental:sismos2021',
            'sismos_2020': 'CTS_sismoinstrumental:sismos2020',
            
            # CATÁLOGOS SÍSMICOS HISTÓRICOS
            'catalogo_historico': 'CTS_sismohistorico:catalogo_historico',
            'catalogo_instrumental': 'CTS_sismoinstrumental:catalogo_instrumental',
            
            # ACTIVIDAD VOLCÁNICA
            'actividad_volcanica': 'CTS_alertavolcan:Actividad_volcanica',
            'alerta_volcan': 'ALERTA_VOLCAN:alertavolcan',
            
            # ÚLTIMO SISMO (TIEMPO REAL)
            'ultimo_sismo': 'grupos:Ultimo_Sismo',
            'ultimo_sismo_cts': 'CTS_ultimosismo:ultimo_sismo',
            
            # ZONIFICACIÓN SÍSMICA
            'zonificacion_sismica': 'ZonificacionSismica:zonificacion_sismica',
            
            # MAPAS DE SACUDIMIENTO
            'sacudimiento': 'SacudimientoSuelo:Sacudimiento',
            'sacudimiento_teorico': 'PGA:Sacudimiento_teorico',
            
            # CENIZAS VOLCÁNICAS
            'cenizas_sabancaya': 'ceniza_sabancaya:cenizas_sabancaya',
            'cenizas_ubinas': 'ceniza_ubinas:cenizas_ubinas'
        }
    
    def get_layer_data(self, layer_key, max_features=1000, bbox=None):
        """
        Obtener datos de una capa específica
        
        Args:
            layer_key (str): Clave de la capa en priority_layers
            max_features (int): Máximo registros a obtener
            bbox (tuple): Bounding box (minx, miny, maxx, maxy)
        
        Returns:
            dict: Datos de la capa
        """
        if layer_key not in self.priority_layers:
            print(f"❌ Capa '{layer_key}' no encontrada")
            print(f"Disponibles: {list(self.priority_layers.keys())}")
            return None
        
        layer_name = self.priority_layers[layer_key]
        print(f"🔄 Obteniendo datos: {layer_key}")
        print(f"   📡 Capa: {layer_name}")
        
        params = {
            'SERVICE': 'WFS',
            'REQUEST': 'GetFeature',
            'VERSION': '2.0.0',
            'TYPENAME': layer_name,
            'OUTPUTFORMAT': 'application/json',
            'MAXFEATURES': max_features
        }
        
        # Agregar bbox si se especifica (para filtrar por región)
        if bbox:
            params['BBOX'] = ','.join(map(str, bbox))
            print(f"   🗺️  Filtro espacial: {bbox}")
        
        try:
            response = requests.get(self.wfs_url, params=params, 
                                  headers=self.headers, timeout=60)
            
            if response.status_code == 200:
                data = response.json()
                
                if 'features' in data:
                    features = data['features']
                    print(f"   ✅ Obtenidos: {len(features)} registros")
                    
                    # Procesar datos
                    processed = self._process_features(features, layer_key)
                    processed['metadata'] = {
                        'layer_key': layer_key,
                        'layer_name': layer_name,
                        'total_features': len(features),
                        'download_time': datetime.now().isoformat(),
                        'bbox_filter': bbox
                    }
                    
                    return processed
                else:
                    print(f"   ⚠️  Sin features en respuesta")
                    return {'features': [], 'metadata': {'error': 'no_features'}}
            else:
                print(f"   ❌ Error HTTP: {response.status_code}")
                return None
                
        except Exception as e:
            print(f"   ❌ Error: {e}")
            return None
    
    def _process_features(self, features, layer_key):
        """Procesar features según el tipo de capa"""
        processed = {
            'features': features,
            'dataframe': None,
            'statistics': {},
            'fields': []
        }
        
        if not features:
            return processed
        
        # Extraer propiedades del primer feature para conocer campos
        sample_props = features[0].get('properties', {})
        processed['fields'] = list(sample_props.keys())
        
        # Crear DataFrame para análisis
        try:
            rows = []
            for feature in features:
                props = feature.get('properties', {})
                geom = feature.get('geometry', {})
                
                # Agregar coordenadas si están disponibles
                if geom and geom.get('coordinates'):
                    coords = geom['coordinates']
                    if geom.get('type') == 'Point' and len(coords) >= 2:
                        props['longitude'] = coords[0]
                        props['latitude'] = coords[1]
                        if len(coords) > 2:
                            props['depth_km'] = coords[2]
                
                rows.append(props)
            
            df = pd.DataFrame(rows)
            processed['dataframe'] = df
            
            # Estadísticas específicas según tipo de datos
            if 'sismos' in layer_key or 'catalogo' in layer_key:
                processed['statistics'] = self._calculate_seismic_stats(df)
            elif 'volcan' in layer_key:
                processed['statistics'] = self._calculate_volcanic_stats(df)
            
        except Exception as e:
            print(f"   ⚠️  Error procesando DataFrame: {e}")
        
        return processed
    
    def _calculate_seismic_stats(self, df):
        """Calcular estadísticas sísmicas"""
        stats = {}
        
        # Buscar campos de magnitud
        mag_fields = [col for col in df.columns 
                     if any(word in col.lower() 
                           for word in ['magnitud', 'magnitude', 'mag', 'ml', 'mw'])]
        
        if mag_fields:
            mag_col = mag_fields[0]
            try:
                magnitudes = pd.to_numeric(df[mag_col], errors='coerce').dropna()
                if len(magnitudes) > 0:
                    stats['magnitude'] = {
                        'count': len(magnitudes),
                        'min': float(magnitudes.min()),
                        'max': float(magnitudes.max()),
                        'mean': float(magnitudes.mean()),
                        'std': float(magnitudes.std())
                    }
            except:
                pass
        
        # Buscar campos de profundidad
        depth_fields = [col for col in df.columns 
                       if any(word in col.lower() 
                             for word in ['profundidad', 'depth', 'prof'])]
        
        if depth_fields:
            depth_col = depth_fields[0]
            try:
                depths = pd.to_numeric(df[depth_col], errors='coerce').dropna()
                if len(depths) > 0:
                    stats['depth'] = {
                        'count': len(depths),
                        'min': float(depths.min()),
                        'max': float(depths.max()),
                        'mean': float(depths.mean())
                    }
            except:
                pass
        
        return stats
    
    def _calculate_volcanic_stats(self, df):
        """Calcular estadísticas volcánicas"""
        stats = {}
        
        if 'nivel' in df.columns:
            levels = df['nivel'].value_counts().to_dict()
            stats['alert_levels'] = levels
        
        return stats
    
    def get_recent_seismic_data(self, years=['2024', '2023', '2022'], max_per_year=500):
        """
        Obtener datos sísmicos recientes (múltiples años)
        
        Args:
            years (list): Años a descargar
            max_per_year (int): Máximo registros por año
        
        Returns:
            dict: Datos sísmicos consolidados
        """
        print("🌍 OBTENIENDO DATOS SÍSMICOS RECIENTES")
        print("=" * 50)
        
        all_seismic_data = []
        successful_years = []
        
        # Departamentos permitidos
        departamentos_permitidos = ['AREQUIPA', 'TACNA', 'AYACUCHO', 'MOQUEGUA', 'CUSCO']
        
        for year in years:
            layer_key = f'sismos_{year}'
            print(f"\n📅 Procesando año {year}...")
            
            data = self.get_layer_data(layer_key, max_features=max_per_year)
            
            if data and data.get('dataframe') is not None:
                df = data['dataframe'].copy()
                df['year'] = year
                
                # Filtrar por departamentos específicos
                if 'epicentro' in df.columns:
                    antes_filtro = len(df)
                    df = df[df['epicentro'].str.upper().isin(departamentos_permitidos)]
                    print(f"   🔍 Filtrado: {antes_filtro} → {len(df)} sismos (solo {', '.join(departamentos_permitidos)})")
                
                # Convertir formato de fecha
                if 'fecha_utc' in df.columns:
                    try:
                        df['fecha_utc'] = pd.to_datetime(df['fecha_utc']).dt.strftime('%d/%m/%Y')
                        print(f"   📅 Formato de fecha convertido a DD/MM/YYYY")
                    except Exception as e:
                        print(f"   ⚠️  No se pudo convertir fecha: {e}")
                
                # Limpiar columna hora_utc (eliminar .000)
                if 'hora_utc' in df.columns:
                    try:
                        df['hora_utc'] = df['hora_utc'].astype(str).str.replace('.000', '', regex=False)
                        print(f"   🕐 Formato de hora limpiado (eliminado .000)")
                    except Exception as e:
                        print(f"   ⚠️  No se pudo limpiar hora: {e}")
                
                if len(df) > 0:
                    all_seismic_data.append(df)
                    successful_years.append(year)
                    
                    # Mostrar estadísticas del año
                    stats = data.get('statistics', {})
                    if 'magnitude' in stats:
                        mag_stats = stats['magnitude']
                        print(f"   📊 {len(df)} sismos filtrados")
                        print(f"   📈 Magnitud: {mag_stats['min']:.1f} - {mag_stats['max']:.1f}")
                else:
                    print(f"   ⚠️  Sin datos después del filtro para {year}")
            else:
                print(f"   ❌ No se pudieron obtener datos para {year}")
        
        if all_seismic_data:
            # Consolidar todos los años
            combined_df = pd.concat(all_seismic_data, ignore_index=True)
            
            # Ordenar por fecha de menor a mayor
            if 'fecha_utc' in combined_df.columns:
                try:
                    # Convertir temporalmente a datetime para ordenar correctamente
                    combined_df['fecha_temp'] = pd.to_datetime(combined_df['fecha_utc'], format='%d/%m/%Y')
                    combined_df = combined_df.sort_values('fecha_temp')
                    combined_df = combined_df.drop('fecha_temp', axis=1)
                    print(f"   📅 Datos ordenados por fecha (menor a mayor)")
                except Exception as e:
                    print(f"   ⚠️  No se pudo ordenar por fecha: {e}")
            
            # Renumerar ID desde 1
            if 'id' in combined_df.columns:
                combined_df['id'] = range(1, len(combined_df) + 1)
                print(f"   🔢 ID renumerado desde 1 hasta {len(combined_df)}")
            
            # Resetear índice después del ordenamiento
            combined_df = combined_df.reset_index(drop=True)
            
            print(f"\n📊 CONSOLIDACIÓN:")
            print(f"   ✅ Años exitosos: {', '.join(successful_years)}")
            print(f"   📈 Total sismos filtrados: {len(combined_df)}")
            print(f"   🗺️  Departamentos: {', '.join(departamentos_permitidos)}")
            
            return {
                'dataframe': combined_df,
                'years': successful_years,
                'total_events': len(combined_df),
                'statistics': self._calculate_seismic_stats(combined_df)
            }
        else:
            print("   ❌ No se pudieron obtener datos sísmicos")
            return None
    
    def get_volcanic_activity(self):
        """Obtener datos de actividad volcánica"""
        print("\n🌋 OBTENIENDO ACTIVIDAD VOLCÁNICA")
        print("=" * 40)
        
        volcanic_data = self.get_layer_data('actividad_volcanica', max_features=100)
        
        if volcanic_data and volcanic_data.get('dataframe') is not None:
            df = volcanic_data['dataframe']
            
            # Ordenar por objectid de menor a mayor
            if 'objectid' in df.columns:
                try:
                    df['objectid'] = pd.to_numeric(df['objectid'], errors='coerce')
                    df = df.sort_values('objectid')
                    df = df.reset_index(drop=True)
                    print(f"   🔢 Datos ordenados por objectid (menor a mayor)")
                except Exception as e:
                    print(f"   ⚠️  No se pudo ordenar por objectid: {e}")
            
            # Agregar columna id al inicio
            df.insert(0, 'id', range(1, len(df) + 1))
            print(f"   🔢 Columna 'id' agregada (1 hasta {len(df)})")
            
            # Actualizar el dataframe en volcanic_data
            volcanic_data['dataframe'] = df
            
            print(f"📊 RESUMEN VOLCÁNICO:")
            if 'nivel' in df.columns:
                levels = df['nivel'].value_counts()
                print("   🚨 Niveles de alerta:")
                for level, count in levels.items():
                    emoji = {'Verde': '🟢', 'Amarillo': '🟡', 'Naranja': '🟠', 'Rojo': '🔴'}.get(level, '⚪')
                    print(f"      {emoji} {level}: {count} volcanes")
            
            # Mostrar volcanes por ubicación si hay coordenadas
            if 'longitude' in df.columns and 'latitude' in df.columns:
                print(f"   📍 Volcanes con coordenadas: {len(df)}")
                
                # Volcanes más activos (nivel más alto)
                if 'nivel' in df.columns:
                    high_alert = df[df['nivel'].isin(['Naranja', 'Rojo'])]
                    if len(high_alert) > 0:
                        print(f"   🚨 Volcanes en alerta alta: {len(high_alert)}")
        
        return volcanic_data
    
    def export_research_dataset(self, data_dict, prefix="igp_research"):
        """
        Exportar datasets para investigación
        
        Args:
            data_dict (dict): Diccionario con datos {nombre: data}
            prefix (str): Prefijo para archivos
        """
        print(f"\n💾 EXPORTANDO DATASETS PARA INVESTIGACIÓN")
        print("=" * 50)
        
        # Rutas de destino
        csv_path = r"C:\Users\lean_\OneDrive\Escritorio\Universidad\Sismo\env"
        json_path = r"C:\Users\lean_\OneDrive\Escritorio\Universidad\Sismo\json"
        
        # Crear directorios si no existen
        import os
        os.makedirs(csv_path, exist_ok=True)
        os.makedirs(json_path, exist_ok=True)
        print(f"   📁 Ruta CSV: {csv_path}")
        print(f"   📁 Ruta JSON: {json_path}")
        
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        exported_files = []
        
        # Mapeo de nombres personalizados
        name_mapping = {
            'sismos_recientes': 'earthquakes',
            'actividad_volcanica': 'volcanoes',
            'ultimo_sismo': 'ultimo_sismo'
        }
        
        for name, data in data_dict.items():
            if data and isinstance(data, dict) and 'dataframe' in data:
                df = data['dataframe']
                if df is not None and not df.empty:
                    # Usar nombre personalizado si existe, sino usar el original
                    custom_name = name_mapping.get(name, name)
                    filename = f"{custom_name}.csv"
                    full_path = os.path.join(csv_path, filename)
                    df.to_csv(full_path, index=False, encoding='utf-8-sig', sep=';')
                    exported_files.append(filename)
                    print(f"   📄 {name} → {filename} ({len(df)} registros)")
        
        # Archivo de metadatos
        metadata = {
            'export_time': timestamp,
            'datasets': list(data_dict.keys()),
            'files': exported_files,
            'csv_path': csv_path,
            'json_path': json_path,
            'source': 'IGP - Instituto Geofísico del Perú',
            'url': 'https://ide.igp.gob.pe/'
        }
        
        metadata_file = f"{prefix}_metadata_{timestamp}.json"
        metadata_full_path = os.path.join(json_path, metadata_file)
        with open(metadata_full_path, 'w', encoding='utf-8') as f:
            json.dump(metadata, f, indent=2, ensure_ascii=False)
        
        print(f"   📋 Metadatos: {metadata_file}")
        print(f"   ✅ Total archivos CSV: {len(exported_files)}")
        print(f"   ✅ Archivo JSON: 1")
        
        return exported_files

def demo_investigacion_completa():
    """Demo completo para investigación con datos reales del IGP"""
    print("🇵🇪 IGP - EXTRACCIÓN COMPLETA PARA INVESTIGACIÓN")
    print("=" * 60)
    print("Extrayendo datos reales identificados en el descubrimiento")
    print()
    
    extractor = IGPDataExtractor()
    
    # 1. Datos sísmicos recientes (últimos 3 años)
    print("1️⃣ DATOS SÍSMICOS RECIENTES")
    seismic_data = extractor.get_recent_seismic_data(['2024', '2023', '2022'])
    
    # 2. Actividad volcánica
    print("\n2️⃣ ACTIVIDAD VOLCÁNICA")
    volcanic_data = extractor.get_volcanic_activity()
    
    # 3. Último sismo registrado
    print("\n3️⃣ ÚLTIMO SISMO REGISTRADO")
    latest_quake = extractor.get_layer_data('ultimo_sismo', max_features=5)
    
    if latest_quake and latest_quake.get('dataframe') is not None:
        df = latest_quake['dataframe']
        
        # Agregar columna id al inicio
        df.insert(0, 'id', range(1, len(df) + 1))
        print(f"   🔢 Columna 'id' agregada (1 hasta {len(df)})")
        
        # Actualizar el dataframe en latest_quake
        latest_quake['dataframe'] = df
        
        print(f"   📊 Últimos sismos: {len(df)}")
        
        # Mostrar información del último sismo
        if len(df) > 0:
            last_event = df.iloc[0]
            print(f"   🌍 ÚLTIMO SISMO REGISTRADO:")
            for field, value in last_event.items():
                if pd.notna(value):
                    print(f"      • {field}: {value}")
    
    # 4. Consolidar y exportar
    print(f"\n4️⃣ EXPORTACIÓN DE DATOS")
    research_data = {}
    
    if seismic_data:
        research_data['sismos_recientes'] = seismic_data
    if volcanic_data:
        research_data['actividad_volcanica'] = volcanic_data
    if latest_quake:
        research_data['ultimo_sismo'] = latest_quake
    
    if research_data:
        exported_files = extractor.export_research_dataset(research_data)
        
        print(f"\n🎯 RESUMEN FINAL:")
        print(f"   ✅ Datasets exitosos: {len(research_data)}")
        print(f"   📄 Archivos exportados: {len(exported_files)}")
        print(f"   🔬 Listo para investigación avanzada")
        
        # Código de ejemplo para usar los datos
        print(f"\n💻 CÓDIGO PARA ANÁLISIS:")
        print(f"```python")
        print(f"import pandas as pd")
        print(f"")
        if 'sismos_recientes' in research_data:
            print(f"# Cargar datos sísmicos")
            print(f"df_sismos = pd.read_csv('{exported_files[0]}', sep=';')")
            print(f"print(f'Sismos analizados: {{len(df_sismos)}}')")
            print(f"")
        print(f"# Análisis estadístico")
        print(f"# Visualizaciones")
        print(f"# Modelos predictivos")
        print(f"```")
    
    return research_data

if __name__ == "__main__":
    # 1. Extracción (Crea los CSV)
    datos_investigacion = demo_investigacion_completa()
    
    print("\n" + "=" * 60)
    print("🏆 EXTRACCIÓN FINALIZADA")
    print("=" * 60)
    
    # 2. Importación (Lee CSV -> Guarda en MySQL)
    try:
        import etl_import
        etl_import.import_data()
    except Exception as e:
        print(f"❌ Error al llamar al importador: {e}")