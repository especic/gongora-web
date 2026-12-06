#!/usr/bin/env python3
"""
Góngora Research — actualizador del banco de datos.

Descarga series históricas de FRED (Reserva Federal de St. Louis) y las guarda
como JSON en /datos para que la web las cargue sin depender de servidores externos.

  datos/fred/<ID>.json   serie completa  {"id", "t": [fechas], "v": [valores]}
  datos/catalogo.json    ligero: lo usa el buscador ⌘K de todas las páginas
  datos/resumen.json     estadísticas y minigráfico de cada serie (data center)

Uso:   python3 scripts/actualizar_datos.py              descarga todo
       python3 scripts/actualizar_datos.py --sin-descarga   solo rehace catálogo y resumen
Solo usa la biblioteca estándar de Python. Se puede ejecutar a diario con GitHub
Actions (ver .github/workflows/datos.yml).

Las unidades están comprobadas una a una contra la ficha de cada serie en FRED.
"""
import csv, io, json, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "datos")
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={}"

# id, nombre, categoría, unidad, ¿apta para backtesting (precio negociable diario)?, organismo de origen
SERIES = [
    # Renta variable
    ("SP500", "S&P 500", "Renta variable", "índice", True, "S&P Dow Jones Indices"),
    ("NASDAQCOM", "Nasdaq Composite", "Renta variable", "índice 5 feb 1971=100", True, "Nasdaq"),
    ("NASDAQ100", "Nasdaq-100", "Renta variable", "índice", True, "Nasdaq"),
    ("DJIA", "Dow Jones Industrial Average", "Renta variable", "índice", True, "S&P Dow Jones Indices"),
    ("NIKKEI225", "Nikkei 225", "Renta variable", "índice", True, "Nikkei Inc."),
    # Volatilidad
    ("VIXCLS", "VIX · volatilidad implícita del S&P 500", "Volatilidad", "índice", False, "Cboe"),
    ("VXNCLS", "VXN · volatilidad implícita del Nasdaq-100", "Volatilidad", "índice", False, "Cboe"),
    ("OVXCLS", "OVX · volatilidad implícita del petróleo", "Volatilidad", "índice", False, "Cboe"),
    ("GVZCLS", "GVZ · volatilidad implícita del oro", "Volatilidad", "índice", False, "Cboe"),
    ("VXEEMCLS", "VXEEM · volatilidad implícita de emergentes", "Volatilidad", "índice", False, "Cboe"),
    # Bancos centrales y liquidez
    ("DFF", "Fed funds efectivo", "Bancos centrales", "%", False, "Fed de Nueva York"),
    ("IORB", "Interés sobre reservas de la Fed (IORB)", "Bancos centrales", "%", False, "Reserva Federal"),
    ("SOFR", "SOFR · repo a un día garantizado", "Bancos centrales", "%", False, "Fed de Nueva York"),
    ("ECBDFR", "Tipo de la facilidad de depósito del BCE", "Bancos centrales", "%", False, "BCE"),
    ("ECBMRRFR", "Tipo de las operaciones principales del BCE", "Bancos centrales", "%", False, "BCE"),
    ("IRSTCB01JPM156N", "Tipo oficial del Banco de Japón", "Bancos centrales", "%", False, "OCDE"),
    ("WALCL", "Balance de la Reserva Federal", "Bancos centrales", "millones $", False, "Reserva Federal"),
    ("WRESBAL", "Reservas de los bancos en la Fed", "Bancos centrales", "millones $", False, "Reserva Federal"),
    ("RRPONTSYD", "Repo inverso a un día de la Fed", "Bancos centrales", "mm $", False, "Fed de Nueva York"),
    ("BOGMBASE", "Base monetaria EE. UU.", "Bancos centrales", "mm $", False, "Reserva Federal"),
    ("M2SL", "Masa monetaria M2 EE. UU.", "Bancos centrales", "mm $", False, "Reserva Federal"),
    ("TOTBKCR", "Crédito bancario EE. UU.", "Bancos centrales", "mm $", False, "Reserva Federal"),
    # Curva de EE. UU.
    ("DGS1MO", "Letra del Tesoro EE. UU. 1 mes", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS3MO", "Letra del Tesoro EE. UU. 3 meses", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS1", "Letra del Tesoro EE. UU. 1 año", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS2", "Bono EE. UU. 2 años", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS5", "Bono EE. UU. 5 años", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS7", "Bono EE. UU. 7 años", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS10", "Bono EE. UU. 10 años", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS20", "Bono EE. UU. 20 años", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("DGS30", "Bono EE. UU. 30 años", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("T10Y2Y", "Pendiente EE. UU. 10 años − 2 años", "Curva de EE. UU.", "p.p.", False, "Fed de St. Louis"),
    ("T10Y3M", "Pendiente EE. UU. 10 años − 3 meses", "Curva de EE. UU.", "p.p.", False, "Fed de St. Louis"),
    ("DFII10", "Tipo real a 10 años EE. UU. (TIPS)", "Curva de EE. UU.", "%", False, "Tesoro de EE. UU."),
    ("T5YIE", "Inflación implícita a 5 años EE. UU.", "Curva de EE. UU.", "%", False, "Fed de St. Louis"),
    ("T10YIE", "Inflación implícita a 10 años EE. UU.", "Curva de EE. UU.", "%", False, "Fed de St. Louis"),
    ("T5YIFR", "Inflación esperada a 5 años dentro de 5 (5y5y)", "Curva de EE. UU.", "%", False, "Fed de St. Louis"),
    ("TEDRATE", "Diferencial TED (serie cerrada en 2022)", "Curva de EE. UU.", "p.p.", False, "Fed de St. Louis"),
    # Deuda soberana a 10 años
    ("IRLTLT01DEM156N", "Bono Alemania 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01FRM156N", "Bono Francia 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01ITM156N", "Bono Italia 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01ESM156N", "Bono España 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01PTM156N", "Bono Portugal 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01GRM156N", "Bono Grecia 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01NLM156N", "Bono Países Bajos 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01CHM156N", "Bono Suiza 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01GBM156N", "Bono Reino Unido 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01JPM156N", "Bono Japón 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01CAM156N", "Bono Canadá 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01AUM156N", "Bono Australia 10 años", "Deuda soberana", "%", False, "OCDE"),
    ("IRLTLT01KRM156N", "Bono Corea del Sur 10 años", "Deuda soberana", "%", False, "OCDE"),
    # Crédito
    ("BAMLH0A0HYM2", "Diferencial high yield EE. UU. (ICE BofA)", "Crédito", "p.p.", False, "ICE Data Indices"),
    ("BAMLH0A0HYM2EY", "Rentabilidad high yield EE. UU. (ICE BofA)", "Crédito", "%", False, "ICE Data Indices"),
    ("BAMLC0A0CM", "Diferencial grado de inversión EE. UU. (ICE BofA)", "Crédito", "p.p.", False, "ICE Data Indices"),
    ("BAMLC0A4CBBB", "Diferencial BBB EE. UU. (ICE BofA)", "Crédito", "p.p.", False, "ICE Data Indices"),
    ("BAMLHE00EHYIOAS", "Diferencial high yield en euros (ICE BofA)", "Crédito", "p.p.", False, "ICE Data Indices"),
    ("BAMLEMCBPIOAS", "Diferencial corporativo emergente (ICE BofA)", "Crédito", "p.p.", False, "ICE Data Indices"),
    ("AAA", "Rentabilidad corporativa Aaa (Moody's)", "Crédito", "%", False, "Moody's"),
    ("BAA", "Rentabilidad corporativa Baa (Moody's)", "Crédito", "%", False, "Moody's"),
    ("MORTGAGE30US", "Hipoteca a 30 años EE. UU.", "Crédito", "%", False, "Freddie Mac"),
    ("MORTGAGE15US", "Hipoteca a 15 años EE. UU.", "Crédito", "%", False, "Freddie Mac"),
    # Energía
    ("DCOILBRENTEU", "Petróleo Brent", "Energía", "$/barril", True, "EIA"),
    ("DCOILWTICO", "Petróleo WTI", "Energía", "$/barril", True, "EIA"),
    ("WTISPLC", "Petróleo WTI mensual (desde 1946)", "Energía", "$/barril", False, "Dow Jones & Company"),
    ("POILBREUSDM", "Petróleo Brent mensual (FMI)", "Energía", "$/barril", False, "FMI"),
    ("DHHNGSP", "Gas natural Henry Hub", "Energía", "$/MMBtu", True, "EIA"),
    ("PNGASEUUSDM", "Gas natural Europa (FMI)", "Energía", "$/MMBtu", False, "FMI"),
    ("PNGASJPUSDM", "Gas natural licuado Asia (FMI)", "Energía", "$/MMBtu", False, "FMI"),
    ("PCOALAUUSDM", "Carbón australiano (FMI)", "Energía", "$/tonelada", False, "FMI"),
    ("PURANUSDM", "Uranio (FMI)", "Energía", "$/libra", False, "FMI"),
    ("GASREGW", "Gasolina regular EE. UU. (surtidor)", "Energía", "$/galón", False, "EIA"),
    ("DHOILNYH", "Gasóleo de calefacción · Nueva York", "Energía", "$/galón", True, "EIA"),
    ("DJFUELUSGULF", "Queroseno de aviación · golfo de EE. UU.", "Energía", "$/galón", True, "EIA"),
    # Metales y agrícolas
    ("PALLFNFINDEXM", "Índice global de materias primas (FMI)", "Metales", "índice 2016=100", False, "FMI"),
    ("PCOPPUSDM", "Cobre (FMI)", "Metales", "$/tonelada", False, "FMI"),
    ("PALUMUSDM", "Aluminio (FMI)", "Metales", "$/tonelada", False, "FMI"),
    ("PNICKUSDM", "Níquel (FMI)", "Metales", "$/tonelada", False, "FMI"),
    ("PIORECRUSDM", "Mineral de hierro (FMI)", "Metales", "$/tonelada", False, "FMI"),
    ("PWHEAMTUSDM", "Trigo (FMI)", "Agrícolas", "$/tonelada", False, "FMI"),
    ("PMAIZMTUSDM", "Maíz (FMI)", "Agrícolas", "$/tonelada", False, "FMI"),
    ("PSOYBUSDM", "Soja (FMI)", "Agrícolas", "$/tonelada", False, "FMI"),
    ("PRICENPQUSDM", "Arroz tailandés (FMI)", "Agrícolas", "$/tonelada", False, "FMI"),
    ("PCOFFOTMUSDM", "Café arábica (FMI)", "Agrícolas", "centavos $/libra", False, "FMI"),
    ("PCOCOUSDM", "Cacao (FMI)", "Agrícolas", "$/tonelada", False, "FMI"),
    ("PSUGAISAUSDM", "Azúcar n.º 11 (FMI)", "Agrícolas", "centavos $/libra", False, "FMI"),
    ("PCOTTINDUSDM", "Algodón (FMI)", "Agrícolas", "centavos $/libra", False, "FMI"),
    ("PBEEFUSDM", "Carne de vacuno (FMI)", "Agrícolas", "centavos $/libra", False, "FMI"),
    # Divisas (Reserva Federal, H.10: cambio a mediodía en Nueva York)
    ("DTWEXBGS", "Dólar ponderado por comercio (amplio)", "Divisas", "índice ene 2006=100", True, "Reserva Federal"),
    ("DTWEXAFEGS", "Dólar frente a economías avanzadas", "Divisas", "índice ene 2006=100", True, "Reserva Federal"),
    ("DTWEXEMEGS", "Dólar frente a economías emergentes", "Divisas", "índice ene 2006=100", True, "Reserva Federal"),
    ("DEXUSEU", "EUR/USD (Fed H.10)", "Divisas", "USD por EUR", True, "Reserva Federal"),
    ("DEXUSUK", "GBP/USD (Fed H.10)", "Divisas", "USD por GBP", True, "Reserva Federal"),
    ("DEXSZUS", "USD/CHF (Fed H.10)", "Divisas", "CHF por USD", True, "Reserva Federal"),
    ("DEXJPUS", "USD/JPY (Fed H.10)", "Divisas", "JPY por USD", True, "Reserva Federal"),
    ("DEXCHUS", "USD/CNY (Fed H.10)", "Divisas", "CNY por USD", True, "Reserva Federal"),
    ("DEXCAUS", "USD/CAD (Fed H.10)", "Divisas", "CAD por USD", True, "Reserva Federal"),
    ("DEXUSAL", "AUD/USD (Fed H.10)", "Divisas", "USD por AUD", True, "Reserva Federal"),
    ("DEXMXUS", "USD/MXN (Fed H.10)", "Divisas", "MXN por USD", True, "Reserva Federal"),
    ("DEXBZUS", "USD/BRL (Fed H.10)", "Divisas", "BRL por USD", True, "Reserva Federal"),
    ("DEXINUS", "USD/INR (Fed H.10)", "Divisas", "INR por USD", True, "Reserva Federal"),
    ("DEXKOUS", "USD/KRW (Fed H.10)", "Divisas", "KRW por USD", True, "Reserva Federal"),
    ("DEXSDUS", "USD/SEK (Fed H.10)", "Divisas", "SEK por USD", True, "Reserva Federal"),
    ("DEXNOUS", "USD/NOK (Fed H.10)", "Divisas", "NOK por USD", True, "Reserva Federal"),
    # Cripto
    ("CBBTCUSD", "Bitcoin (Coinbase)", "Cripto", "$", True, "Coinbase"),
    ("CBETHUSD", "Ethereum (Coinbase)", "Cripto", "$", True, "Coinbase"),
    # Actividad EE. UU.
    ("GDP", "PIB nominal EE. UU.", "Actividad EE. UU.", "mm $ (tasa anual)", False, "BEA"),
    ("GDPC1", "PIB real EE. UU.", "Actividad EE. UU.", "mm $ encadenados de 2017", False, "BEA"),
    ("A191RL1Q225SBEA", "Crecimiento del PIB real EE. UU.", "Actividad EE. UU.", "% trimestral anualizado", False, "BEA"),
    ("INDPRO", "Producción industrial EE. UU.", "Actividad EE. UU.", "índice 2022=100", False, "Reserva Federal"),
    ("TCU", "Utilización de la capacidad EE. UU.", "Actividad EE. UU.", "%", False, "Reserva Federal"),
    ("IPG2211A2N", "Producción de electricidad y gas EE. UU.", "Actividad EE. UU.", "índice 2022=100", False, "Reserva Federal"),
    ("DGORDER", "Pedidos de bienes duraderos EE. UU.", "Actividad EE. UU.", "millones $", False, "Census Bureau"),
    ("NEWORDER", "Pedidos de bienes de equipo (sin defensa ni aviones)", "Actividad EE. UU.", "millones $", False, "Census Bureau"),
    ("BUSINV", "Inventarios empresariales EE. UU.", "Actividad EE. UU.", "millones $", False, "Census Bureau"),
    ("ISRATIO", "Ratio inventarios / ventas EE. UU.", "Actividad EE. UU.", "ratio", False, "Census Bureau"),
    ("RSAFS", "Ventas minoristas EE. UU.", "Actividad EE. UU.", "millones $", False, "Census Bureau"),
    ("TTLCONS", "Gasto en construcción EE. UU.", "Actividad EE. UU.", "millones $ (tasa anual)", False, "Census Bureau"),
    ("CP", "Beneficios empresariales después de impuestos", "Actividad EE. UU.", "mm $ (tasa anual)", False, "BEA"),
    # Empleo EE. UU.
    ("UNRATE", "Tasa de paro EE. UU.", "Empleo EE. UU.", "%", False, "BLS"),
    ("U6RATE", "Paro amplio U-6 EE. UU.", "Empleo EE. UU.", "%", False, "BLS"),
    ("PAYEMS", "Empleo no agrícola EE. UU.", "Empleo EE. UU.", "miles de personas", False, "BLS"),
    ("CIVPART", "Tasa de actividad EE. UU.", "Empleo EE. UU.", "%", False, "BLS"),
    ("EMRATIO", "Tasa de empleo EE. UU.", "Empleo EE. UU.", "% de la población", False, "BLS"),
    ("JTSJOL", "Vacantes de empleo EE. UU. (JOLTS)", "Empleo EE. UU.", "miles", False, "BLS"),
    ("ICSA", "Peticiones iniciales de subsidio de paro", "Empleo EE. UU.", "personas", False, "Dpto. de Trabajo"),
    ("CCSA", "Perceptores del subsidio de paro", "Empleo EE. UU.", "personas", False, "Dpto. de Trabajo"),
    ("CES0500000003", "Salario medio por hora EE. UU.", "Empleo EE. UU.", "$/hora", False, "BLS"),
    ("AWHAETP", "Horas semanales medias EE. UU.", "Empleo EE. UU.", "horas", False, "BLS"),
    ("SAHMREALTIME", "Regla de Sahm · señal de recesión", "Empleo EE. UU.", "p.p.", False, "Fed de St. Louis"),
    # Precios EE. UU.
    ("CPIAUCSL", "IPC EE. UU. (índice)", "Precios EE. UU.", "índice 1982-84=100", False, "BLS"),
    ("CPILFESL", "IPC subyacente EE. UU. (índice)", "Precios EE. UU.", "índice 1982-84=100", False, "BLS"),
    ("PCEPI", "Deflactor PCE EE. UU.", "Precios EE. UU.", "índice 2017=100", False, "BEA"),
    ("PCEPILFE", "Deflactor PCE subyacente EE. UU.", "Precios EE. UU.", "índice 2017=100", False, "BEA"),
    ("PPIACO", "Precios de producción EE. UU. (todas las materias)", "Precios EE. UU.", "índice 1982=100", False, "BLS"),
    ("MICH", "Inflación esperada a 1 año (U. Michigan)", "Precios EE. UU.", "%", False, "Universidad de Michigan"),
    # Vivienda EE. UU.
    ("CSUSHPINSA", "Precio de la vivienda EE. UU. (Case-Shiller)", "Vivienda EE. UU.", "índice ene 2000=100", False, "S&P Cotality Case-Shiller"),
    ("MSPUS", "Precio mediano de la vivienda nueva EE. UU.", "Vivienda EE. UU.", "$", False, "Census Bureau"),
    ("HOUST", "Viviendas iniciadas EE. UU.", "Vivienda EE. UU.", "miles (tasa anual)", False, "Census Bureau"),
    ("PERMIT", "Permisos de construcción EE. UU.", "Vivienda EE. UU.", "miles (tasa anual)", False, "Census Bureau"),
    ("HSN1F", "Ventas de vivienda nueva EE. UU.", "Vivienda EE. UU.", "miles (tasa anual)", False, "Census Bureau"),
    ("RHORUSQ156N", "Tasa de propiedad de la vivienda EE. UU.", "Vivienda EE. UU.", "%", False, "Census Bureau"),
    ("RRVRUSQ156N", "Viviendas en alquiler vacías EE. UU.", "Vivienda EE. UU.", "%", False, "Census Bureau"),
    # Hogares EE. UU.
    ("PCE", "Consumo privado EE. UU.", "Hogares EE. UU.", "mm $ (tasa anual)", False, "BEA"),
    ("DSPIC96", "Renta disponible real EE. UU.", "Hogares EE. UU.", "mm $ encadenados de 2017", False, "BEA"),
    ("PSAVERT", "Tasa de ahorro de los hogares EE. UU.", "Hogares EE. UU.", "%", False, "BEA"),
    ("TOTALSL", "Crédito al consumo EE. UU.", "Hogares EE. UU.", "millones $", False, "Reserva Federal"),
    ("TOTALSA", "Ventas de vehículos EE. UU.", "Hogares EE. UU.", "millones (tasa anual)", False, "BEA"),
    ("UMCSENT", "Confianza del consumidor (U. Michigan)", "Hogares EE. UU.", "índice 1966T1=100", False, "Universidad de Michigan"),
    ("POPTHM", "Población EE. UU.", "Hogares EE. UU.", "miles", False, "BEA"),
    # Finanzas públicas EE. UU.
    ("GFDEBTN", "Deuda pública federal EE. UU.", "Finanzas públicas EE. UU.", "millones $", False, "Tesoro de EE. UU."),
    ("GFDEGDQ188S", "Deuda federal EE. UU. (% del PIB)", "Finanzas públicas EE. UU.", "% del PIB", False, "OMB · Fed de St. Louis"),
    ("FYFSD", "Superávit (+) o déficit (−) federal EE. UU.", "Finanzas públicas EE. UU.", "millones $ (año fiscal)", False, "OMB"),
    ("A091RC1Q027SBEA", "Pago de intereses del Gobierno federal", "Finanzas públicas EE. UU.", "mm $ (tasa anual)", False, "BEA"),
    ("W006RC1Q027SBEA", "Ingresos fiscales del Gobierno federal", "Finanzas públicas EE. UU.", "mm $ (tasa anual)", False, "BEA"),
    # Comercio exterior
    ("BOPGSTB", "Balanza comercial EE. UU. (bienes y servicios)", "Comercio exterior", "millones $", False, "BEA · Census Bureau"),
    ("EXPGS", "Exportaciones EE. UU.", "Comercio exterior", "mm $ (tasa anual)", False, "BEA"),
    ("IMPGS", "Importaciones EE. UU.", "Comercio exterior", "mm $ (tasa anual)", False, "BEA"),
    ("EXPCH", "Exportaciones de EE. UU. a China", "Comercio exterior", "millones $", False, "Census Bureau"),
    ("IMPCH", "Importaciones de EE. UU. desde China", "Comercio exterior", "millones $", False, "Census Bureau"),
    # Transporte y logística
    ("TSIFRGHT", "Transporte de mercancías EE. UU. (TSI)", "Transporte y logística", "índice 2000=100", False, "Dpto. de Transporte (BTS)"),
    ("TRUCKD11", "Toneladas transportadas por camión EE. UU.", "Transporte y logística", "índice 2015=100", False, "American Trucking Associations"),
    ("RAILFRTCARLOADSD11", "Vagones de mercancías cargados EE. UU.", "Transporte y logística", "vagones", False, "Dpto. de Transporte (BTS)"),
    ("FRGSHPUSM649NCIS", "Envíos de mercancías (índice Cass)", "Transporte y logística", "índice ene 1990=1", False, "Cass Information Systems"),
    ("LOADFACTOR", "Ocupación de los vuelos (aerolíneas EE. UU.)", "Transporte y logística", "%", False, "Dpto. de Transporte (BTS)"),
    ("PCU483111483111", "Precio del flete marítimo de altura (PPI)", "Transporte y logística", "índice jun 1988=100", False, "BLS"),
    # Riesgo y ciclo
    ("STLFSI4", "Estrés financiero (Fed de St. Louis)", "Riesgo y ciclo", "índice", False, "Fed de St. Louis"),
    ("NFCI", "Condiciones financieras (Fed de Chicago)", "Riesgo y ciclo", "índice", False, "Fed de Chicago"),
    ("USEPUINDXD", "Incertidumbre de política económica EE. UU.", "Riesgo y ciclo", "índice", False, "Baker, Bloom y Davis"),
    ("GEPUCURRENT", "Incertidumbre de política económica global", "Riesgo y ciclo", "índice", False, "Baker, Bloom y Davis"),
    ("USREC", "Recesión en EE. UU. según el NBER (1 = sí)", "Riesgo y ciclo", "1 o 0", False, "NBER · Fed de St. Louis"),
    # Europa
    ("CLVMEURSCAB1GQEA19", "PIB real eurozona", "Europa", "millones € encadenados de 2010", False, "Eurostat"),
    ("CLVMNACSCAB1GQDE", "PIB real Alemania", "Europa", "millones € encadenados de 2010", False, "Eurostat"),
    ("CLVMNACSCAB1GQFR", "PIB real Francia", "Europa", "millones € encadenados de 2010", False, "Eurostat"),
    ("CLVMNACSCAB1GQIT", "PIB real Italia", "Europa", "millones € encadenados de 2010", False, "Eurostat"),
    ("CLVMNACSCAB1GQES", "PIB real España", "Europa", "millones € encadenados de 2010", False, "Eurostat"),
    ("CP0000EZ19M086NEST", "IPCA eurozona (índice)", "Europa", "índice 2025=100", False, "Eurostat"),
    ("CP0000DEM086NEST", "IPCA Alemania (índice)", "Europa", "índice 2025=100", False, "Eurostat"),
    ("CP0000FRM086NEST", "IPCA Francia (índice)", "Europa", "índice 2025=100", False, "Eurostat"),
    ("CP0000ESM086NEST", "IPCA España (índice)", "Europa", "índice 2025=100", False, "Eurostat"),
    ("LRHUTTTTEZM156S", "Tasa de paro eurozona", "Europa", "%", False, "OCDE"),
    ("LRHUTTTTDEM156S", "Tasa de paro Alemania", "Europa", "%", False, "OCDE"),
    ("LRHUTTTTESM156S", "Tasa de paro España", "Europa", "%", False, "OCDE"),
    ("CPALTT01CHM659N", "IPC Suiza", "Europa", "% interanual", False, "OCDE"),
    ("IR3TIB01CHM156N", "Tipo interbancario a 3 meses Suiza", "Europa", "%", False, "OCDE"),
    # Asia
    ("MKTGDPCNA646NWDB", "PIB de China", "Asia", "$ corrientes", False, "Banco Mundial"),
    ("MKTGDPINA646NWDB", "PIB de India", "Asia", "$ corrientes", False, "Banco Mundial"),
]


def descargar(sid):
    # El CDN de FRED deja colgadas algunas cabeceras User-Agent; la de curl funciona.
    req = urllib.request.Request(FRED.format(sid), headers={"User-Agent": "curl/8.7.1"})
    for intento in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                texto = r.read().decode("utf-8")
            break
        except Exception:  # noqa: BLE001
            if intento == 2:
                raise
            time.sleep(2 + intento * 3)
    t, v = [], []
    for fila in csv.reader(io.StringIO(texto)):
        if len(fila) < 2 or fila[0].startswith("observation") or fila[0] == "DATE":
            continue
        try:
            val = float(fila[1])
        except ValueError:
            continue  # FRED marca los días sin dato con "."
        t.append(fila[0]); v.append(round(val, 6))
    return t, v


def frecuencia(t):
    if len(t) < 3:
        return "?"
    d = (datetime.fromisoformat(t[-1]) - datetime.fromisoformat(t[-3])).days / 2
    return "diaria" if d < 4 else "semanal" if d < 9 else "mensual" if d < 40 else "trimestral" if d < 100 else "anual"


def sig(x, n=5):
    """Redondeo a n cifras significativas (minigráficos más ligeros)."""
    return float(f"{x:.{n}g}")


def resumen(t, v):
    """Estadísticas de la serie completa y minigráfico de los últimos 5 años (≤ 60 puntos)."""
    fin = datetime.fromisoformat(t[-1])
    hace1 = (fin - timedelta(days=365)).date().isoformat()
    i1 = max((i for i, x in enumerate(t) if x <= hace1), default=None)
    desde = (fin - timedelta(days=5 * 365)).date().isoformat()
    tramo = [(x, y) for x, y in zip(t, v) if x >= desde] or list(zip(t, v))
    paso = max(1, -(-len(tramo) // 60))
    sp = [sig(y) for _, y in tramo[paso - 1::paso]]
    if tramo and sp[-1] != sig(tramo[-1][1]):
        sp.append(sig(tramo[-1][1]))
    imax = max(range(len(v)), key=v.__getitem__); imin = min(range(len(v)), key=v.__getitem__)
    ult = v[-1]
    return {
        "prev": v[-2] if len(v) > 1 else None, "a1": v[i1] if i1 is not None else None, "a1t": t[i1] if i1 is not None else None,
        "max": v[imax], "maxt": t[imax], "min": v[imin], "mint": t[imin],
        "pct": round(100 * sum(1 for y in v if y <= ult) / len(v), 1),   # percentil del último dato en su historia
        "sp": sp, "spt": tramo[0][0],
    }


def procesar(fila, descargar_ahora=True):
    sid = fila[0]
    ruta = os.path.join(RAIZ, "fred", f"{sid}.json")
    if descargar_ahora:
        t, v = descargar(sid)
        if not t:
            raise ValueError("serie vacía")
        with open(ruta, "w") as f:
            json.dump({"id": sid, "t": t, "v": v}, f, separators=(",", ":"))
    else:
        with open(ruta) as f:
            d = json.load(f)
        t, v = d["t"], d["v"]
    return t, v


def main():
    solo_local = "--sin-descarga" in sys.argv
    os.makedirs(os.path.join(RAIZ, "fred"), exist_ok=True)
    catalogo, res, fallos = [], {}, []

    def tarea(fila):
        try:
            return fila, procesar(fila, not solo_local), None
        except Exception as e:  # noqa: BLE001
            return fila, None, e

    with ThreadPoolExecutor(1 if solo_local else 4) as ex:
        for (sid, nombre, cat, unidad, precio, origen), datos, err in ex.map(tarea, SERIES):
            if err:
                fallos.append(sid); print(f"  ✗ {sid:<22} {err}"); continue
            t, v = datos
            catalogo.append({
                "id": sid, "nombre": nombre, "cat": cat, "unidad": unidad, "precio": precio,
                "freq": frecuencia(t), "inicio": t[0], "fin": t[-1], "ultimo": v[-1], "n": len(t),
                "fuente": "FRED · Reserva Federal de St. Louis", "origen": origen,
            })
            res[sid] = resumen(t, v)
            print(f"  ✓ {sid:<22} {len(t):>6} obs  {t[0]} → {t[-1]}")
    ahora = datetime.now(timezone.utc).isoformat(timespec="minutes")
    if solo_local:  # sin descarga, la fecha de actualización sigue siendo la de la última descarga
        try:
            with open(os.path.join(RAIZ, "catalogo.json")) as f:
                ahora = json.load(f).get("actualizado", ahora)
        except (OSError, ValueError):
            pass
    with open(os.path.join(RAIZ, "catalogo.json"), "w") as f:
        json.dump({"actualizado": ahora, "series": catalogo}, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(RAIZ, "resumen.json"), "w") as f:
        json.dump({"actualizado": ahora, "series": res}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"\n{len(catalogo)} series guardadas, {len(fallos)} fallos {fallos if fallos else ''}")
    return 1 if len(fallos) > len(SERIES) // 2 else 0


if __name__ == "__main__":
    sys.exit(main())
