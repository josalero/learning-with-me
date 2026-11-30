// Cotiza, Guía de gamas para artículos del hogar, edición 1.0 (noviembre de 2026).
export const GUIDE_VERSION = '1.0';
export type HouseholdRule = {
  family: string; fixed: string; economy: string; balanced: string; premium: string; page?: number; revision?: number;
};
export type HouseholdGuide = { version: string; revision: number; rules: HouseholdRule[]; general: HouseholdRule };
export const householdRules: HouseholdRule[] = [
  {
    "family": "Colchón",
    "fixed": "Talla, firmeza solicitada y altura máxima",
    "economy": "Núcleo monobloque de espuma o resortes interconectados, con acolchado sencillo.",
    "balanced": "Resortes ensacados o núcleo con densidad declarada, más una capa de confort diferenciada.",
    "premium": "Núcleo y capas descritos por separado, con soporte por zonas o refuerzo perimetral documentado.",
    "page": 3
  },
  {
    "family": "Base de cama",
    "fixed": "Talla, carga y espacio disponible",
    "economy": "Marco fijo de listones o plataforma sencilla con carga admisible declarada.",
    "balanced": "Marco con apoyo central o travesaños de refuerzo y herrajes accesibles.",
    "premium": "Soporte reforzado con listones o módulos sustituibles individualmente y repuestos identificados.",
    "page": 3
  },
  {
    "family": "Almohada",
    "fixed": "Altura y postura preferida",
    "economy": "Relleno de fibra o espuma de una pieza, con funda fija.",
    "balanced": "Funda lavable y relleno cuya firmeza o altura especifica el fabricante.",
    "premium": "Altura ajustable mediante capas o relleno extraíble, con funda y componentes lavables según ficha.",
    "page": 3
  },
  {
    "family": "Juego de sábanas",
    "fixed": "Talla, profundidad y piezas por juego",
    "economy": "Poliéster o microfibra estándar con composición identificada.",
    "balanced": "Algodón o mezcla con algodón y composición declarada, con elástico perimetral.",
    "premium": "Percal o satén de algodón de fibra larga, o lino de composición documentada, con costuras reforzadas.",
    "page": 3
  },
  {
    "family": "Protector de colchón",
    "fixed": "Talla y barrera requerida",
    "economy": "Cubierta ajustable con barrera impermeable declarada.",
    "balanced": "Barrera impermeable, ajuste en todo el perímetro y temperatura de lavado especificada.",
    "premium": "Barrera y ajuste documentados, con resistencia a lavados repetidos acreditada para el modelo.",
    "page": 3
  },
  {
    "family": "Cobija y cubrecama",
    "fixed": "Medidas y abrigo deseado",
    "economy": "Tejido sencillo con remate básico.",
    "balanced": "Bordes reforzados y composición y lavado a máquina documentados.",
    "premium": "Tejido y remates reforzados con estabilidad dimensional o resistencia al lavado documentada.",
    "page": 3
  },
  {
    "family": "Edredón y funda",
    "fixed": "Talla, abrigo y piezas incluidas",
    "economy": "Relleno sintético y costura perimetral.",
    "balanced": "Costuras por secciones para distribuir el relleno y funda desmontable.",
    "premium": "Tabiques o compartimentos definidos, peso de relleno declarado y funda con anclajes internos.",
    "page": 3
  },
  {
    "family": "Toalla de baño y de mano",
    "fixed": "Medida y función de cada pieza",
    "economy": "Rizo de composición declarada y dobladillo sencillo.",
    "balanced": "Algodón con gramaje declarado y bordes reforzados.",
    "premium": "Bordes reforzados y desempeño documentado tras lavados repetidos, como encogimiento o resistencia del color.",
    "page": 4
  },
  {
    "family": "Alfombra de baño",
    "fixed": "Medidas y base antideslizante si se exige",
    "economy": "Pieza lavable de capa sencilla.",
    "balanced": "Tejido absorbente con bordes ribeteados y base apta para el piso previsto.",
    "premium": "Construcción para lavado frecuente con estabilidad dimensional y conservación de la base documentadas.",
    "page": 4
  },
  {
    "family": "Cortina de ducha",
    "fixed": "Ancho, caída y fijación",
    "economy": "Lámina lavable con perforaciones simples.",
    "balanced": "Tejido lavable con ojales reforzados y dobladillo lastrado.",
    "premium": "Cortina exterior con forro impermeable desmontable y repuesto disponible en la misma medida.",
    "page": 4
  },
  {
    "family": "Dispensador de jabón",
    "fixed": "Capacidad y método de instalación",
    "economy": "Depósito rellenable con bomba fija de plástico.",
    "balanced": "Depósito desmontable y bomba que se abre para limpieza.",
    "premium": "Depósito lavable con bomba y juntas sustituibles identificadas.",
    "page": 4
  },
  {
    "family": "Papelera de baño",
    "fixed": "Capacidad y espacio disponible",
    "economy": "Recipiente lavable con tapa sencilla.",
    "balanced": "Pedal y cubeta interior extraíble.",
    "premium": "Cubeta extraíble, cierre amortiguado y mecanismo de pedal sustituible.",
    "page": 4
  },
  {
    "family": "Toallero y portarrollos",
    "fixed": "Longitud y tipo de anclaje",
    "economy": "Pieza fija con acabado básico y fijaciones incluidas.",
    "balanced": "Material y tratamiento frente a la humedad identificados, con anclajes reemplazables.",
    "premium": "Acero inoxidable de grado declarado o sistema equivalente con resistencia a la corrosión documentada y fijaciones de repuesto.",
    "page": 4
  },
  {
    "family": "Secadora de cabello",
    "fixed": "Tensión, formato y uso previsto",
    "economy": "Temperatura y velocidad combinadas en un mando sencillo.",
    "balanced": "Temperatura y velocidad independientes, con filtro accesible.",
    "premium": "Filtro mantenible y motor con vida de servicio documentada o recambios identificados.",
    "page": 4
  },
  {
    "family": "Sofá y sillón",
    "fixed": "Plazas, ancho y tipo de uso",
    "economy": "Bastidor fijo con tapizado y cojines fijos.",
    "balanced": "Bastidor reforzado y cojines o fundas desmontables para mantenimiento.",
    "premium": "Bastidor y suspensión descritos, densidad de espuma declarada y resistencia a la abrasión documentada.",
    "page": 5
  },
  {
    "family": "Sofá cama",
    "fixed": "Medida de descanso y plazas",
    "economy": "Respaldo abatible con superficie de descanso formada por los cojines.",
    "balanced": "Mecanismo desplegable y superficie de descanso independiente del asiento.",
    "premium": "Colchón reemplazable y mecanismo con prueba de ciclos o disponibilidad documentada de recambios.",
    "page": 5
  },
  {
    "family": "Mesa de comedor",
    "fixed": "Medidas y puestos",
    "economy": "Tablero laminado con canto sencillo y estructura fija.",
    "balanced": "Tablero sellado en cantos y uniones reforzadas o ajustables.",
    "premium": "Superficie con resistencia al desgaste documentada o que admite restauración, con base y uniones reparables.",
    "page": 5
  },
  {
    "family": "Sillas y bancos",
    "fixed": "Altura de asiento, plazas y carga",
    "economy": "Estructura sencilla con asiento fijo.",
    "balanced": "Uniones reforzadas y protectores de patas reemplazables.",
    "premium": "Estructura con ensayo de carga o fatiga documentado y asiento, tapizado o apoyos reemplazables.",
    "page": 5
  },
  {
    "family": "Mesa de centro y lateral",
    "fixed": "Dimensiones y uso",
    "economy": "Superficie laminada o moldeada y patas fijas.",
    "balanced": "Superficie sellada con estructura reforzada y niveladores.",
    "premium": "Superficie reparable o resistente al desgaste documentado y repuestos para las piezas de apoyo.",
    "page": 5
  },
  {
    "family": "Mueble de TV y aparador",
    "fixed": "Ancho, carga y ventilación",
    "economy": "Tablero de estantes abiertos o puertas sencillas.",
    "balanced": "Cantos sellados y bisagras ajustables o canales para cables.",
    "premium": "Herrajes sustituibles con carga o ciclos declarados y módulos que admiten reparación.",
    "page": 5
  },
  {
    "family": "Clóset y armario",
    "fixed": "Medidas y distribución mínima",
    "economy": "Cuerpo de tablero con barra y repisas fijas.",
    "balanced": "Bordes sellados, repisas regulables y bisagras ajustables.",
    "premium": "Sistema modular con herrajes reemplazables y capacidad declarada de barras y repisas.",
    "page": 6
  },
  {
    "family": "Cómoda y mesa de noche",
    "fixed": "Medidas y número de cajones",
    "economy": "Cajones con guía sencilla y tiradores fijos.",
    "balanced": "Correderas metálicas y herrajes reemplazables.",
    "premium": "Correderas de extensión total con carga declarada, cierre amortiguado y recambios disponibles.",
    "page": 6
  },
  {
    "family": "Estantería",
    "fixed": "Ancho, profundidad y carga mínima",
    "economy": "Estantes fijos y carga admisible identificada.",
    "balanced": "Estantes regulables con refuerzo y carga declarada por nivel.",
    "premium": "Sistema modular con capacidad por configuración y repisas o soportes de recambio.",
    "page": 6
  },
  {
    "family": "Escritorio",
    "fixed": "Superficie y altura de trabajo",
    "economy": "Tablero fijo sobre base sencilla.",
    "balanced": "Base reforzada con niveladores y superficie sellada.",
    "premium": "Bastidor reparable y superficie reemplazable, con carga o resistencia al desgaste documentada.",
    "page": 6
  },
  {
    "family": "Silla de oficina",
    "fixed": "Horas de uso, ajuste y carga",
    "economy": "Respaldo fijo y ajuste de altura del asiento.",
    "balanced": "Altura, inclinación y soporte lumbar ajustables.",
    "premium": "Regulación de profundidad y tensión, con ensayos de uso o recambios del mecanismo documentados.",
    "page": 6
  },
  {
    "family": "Perchas y organizadores",
    "fixed": "Tipo de prenda y espacio útil",
    "economy": "Pieza moldeada o cesta de pared sencilla.",
    "balanced": "Cuerpo reforzado con superficies antideslizantes o separadores ajustables.",
    "premium": "Construcción modular o reparable con carga declarada y piezas de recambio.",
    "page": 6
  },
  {
    "family": "Espejo",
    "fixed": "Medidas y sistema de montaje",
    "economy": "Vidrio con respaldo simple y herrajes identificados.",
    "balanced": "Canto pulido o protegido y respaldo apto para la humedad cuando corresponda.",
    "premium": "Protección del respaldo y los bordes documentada para la exposición prevista, con herrajes reemplazables.",
    "page": 7
  },
  {
    "family": "Tapete y alfombra interior",
    "fixed": "Área y tránsito esperado",
    "economy": "Tejido sencillo con borde básico.",
    "balanced": "Bordes reforzados y método de limpieza identificado para la fibra.",
    "premium": "Clase de tránsito o resistencia al desgaste documentada y limpieza profesional o reparación admitidas.",
    "page": 7
  },
  {
    "family": "Zapatera y perchero",
    "fixed": "Espacio y capacidad mínima",
    "economy": "Bastidor fijo con ganchos o repisas sencillos.",
    "balanced": "Uniones reforzadas y repisas o ganchos regulables.",
    "premium": "Carga documentada por nivel o gancho y piezas de repuesto en la misma línea.",
    "page": 7
  },
  {
    "family": "Basurero de cocina",
    "fixed": "Litros y espacio para apertura",
    "economy": "Recipiente lavable con tapa simple.",
    "balanced": "Pedal y cubeta interior extraíble.",
    "premium": "Pedal y bisagra sustituibles, con resistencia a ciclos de apertura documentada o cierre amortiguado mantenible.",
    "page": 7
  },
  {
    "family": "Reloj de pared",
    "fixed": "Tamaño y legibilidad",
    "economy": "Mecanismo básico a batería y carcasa fija.",
    "balanced": "Mecanismo silencioso documentado y acceso para mantenimiento.",
    "premium": "Mecanismo reemplazable con tolerancia de marcha declarada y componentes de montaje disponibles.",
    "page": 7
  },
  {
    "family": "Cuadro o lámina enmarcada",
    "fixed": "Medidas, imagen y estilo",
    "economy": "Impresión en papel estándar con marco sencillo.",
    "balanced": "Soporte y técnica especificados, con marco desmontable para cambiar la lámina.",
    "premium": "Impresión y soporte de conservación documentada, con protección frente a radiación UV identificada.",
    "page": 7
  },
  {
    "family": "Refrigeradora",
    "fixed": "Volumen útil y espacio de apertura",
    "economy": "Controles de temperatura básicos y distribución fija o sencilla.",
    "balanced": "Deshielo automático, estantes regulables y control de temperatura graduable.",
    "premium": "Control independiente por compartimento con circuitos separados o zona de temperatura o humedad regulable.",
    "page": 8
  },
  {
    "family": "Cocina y plantilla",
    "fixed": "Energía, ancho y zonas de cocción",
    "economy": "Mandos de potencia sencillos y zonas de tamaño fijo.",
    "balanced": "Ajuste fino de potencia y al menos una zona adaptable a diferentes recipientes.",
    "premium": "Zonas flexibles o regulación por sensor con control independiente documentado. Evaluar dentro de la misma tecnología.",
    "page": 8
  },
  {
    "family": "Horno",
    "fixed": "Volumen, fuente y ancho",
    "economy": "Horneado convencional con termostato.",
    "balanced": "Convección con ventilador y selección de modos de calor.",
    "premium": "Convección con control por sonda de alimento o regulación de vapor documentada.",
    "page": 8
  },
  {
    "family": "Microondas",
    "fixed": "Volumen y función requerida",
    "economy": "Calentamiento por tiempo y niveles de potencia.",
    "balanced": "Potencia graduable y descongelación por peso o cocción por etapas.",
    "premium": "Regulación continua de potencia o sensores que ajustan la cocción según el alimento.",
    "page": 8
  },
  {
    "family": "Lavaplatos automático",
    "fixed": "Cubiertos por ciclo y hueco",
    "economy": "Ciclos fijos y canastas de configuración básica.",
    "balanced": "Canastas ajustables y ciclo de consumo o secado documentado.",
    "premium": "Sensores de suciedad que adaptan el ciclo, con consumos y nivel de ruido declarados.",
    "page": 8
  },
  {
    "family": "Extractor y campana",
    "fixed": "Ancho, salida o recirculación",
    "economy": "Velocidades fijas y filtro de grasa extraíble.",
    "balanced": "Filtro metálico lavable, con caudal y nivel sonoro declarados.",
    "premium": "Regulación automática por sensor o motor con control continuo, con caudal y ruido por modo documentados.",
    "page": 8
  },
  {
    "family": "Congelador independiente",
    "fixed": "Volumen útil y formato",
    "economy": "Termostato manual y canastas sencillas.",
    "balanced": "Control graduable con lectura de temperatura y distribución regulable.",
    "premium": "Alarma de desviación de temperatura y registro o control diferenciado de zonas.",
    "page": 8
  },
  {
    "family": "Cafetera de goteo",
    "fixed": "Tazas por ciclo y tipo de filtro",
    "economy": "Extracción de un ciclo con encendido manual.",
    "balanced": "Temporizador programable y canasta extraíble.",
    "premium": "Control documentado de temperatura o preinfusión y piezas de extracción reemplazables.",
    "page": 9
  },
  {
    "family": "Cafetera de espresso",
    "fixed": "Tipo de café y bebidas requeridas",
    "economy": "Extracción básica con mando manual.",
    "balanced": "Control de dosis y vaporizador regulable o grupo desmontable.",
    "premium": "Control de temperatura documentado y ajuste de extracción, con mantenimiento y recambios del grupo.",
    "page": 9
  },
  {
    "family": "Licuadora",
    "fixed": "Volumen de jarra y preparaciones",
    "economy": "Jarra para líquidos y mezclas ligeras con controles básicos.",
    "balanced": "Función de pulso y aptitud para triturar hielo declarada.",
    "premium": "Capacidad documentada para mezclas densas y acople o conjunto de cuchillas reemplazable.",
    "page": 9
  },
  {
    "family": "Arrocera",
    "fixed": "Capacidad de arroz crudo",
    "economy": "Ciclo de cocción y mantenimiento de calor.",
    "balanced": "Olla interior extraíble con marcas de nivel y programas diferenciados.",
    "premium": "Sensor que ajusta el ciclo al contenido y olla interior disponible como repuesto.",
    "page": 9
  },
  {
    "family": "Tostadora",
    "fixed": "Número y ancho de ranuras",
    "economy": "Selector de tostado y expulsión al finalizar.",
    "balanced": "Centrado de rebanadas, bandeja extraíble y función de descongelar.",
    "premium": "Control independiente por zona o ajuste por sensor, con construcción reparable documentada.",
    "page": 9
  },
  {
    "family": "Hervidor eléctrico",
    "fixed": "Capacidad y tensión",
    "economy": "Hervido con apagado automático.",
    "balanced": "Selección de temperaturas y filtro extraíble.",
    "premium": "Temperatura configurable con retención regulada y precisión o tolerancia declarada.",
    "page": 9
  },
  {
    "family": "Freidora de aire",
    "fixed": "Volumen útil y porciones",
    "economy": "Canasta sencilla con controles de tiempo y temperatura.",
    "balanced": "Control digital y piezas interiores desmontables para limpieza.",
    "premium": "Control por sonda o zonas independientes sincronizables, con repuestos de canastas disponibles.",
    "page": 9
  },
  {
    "family": "Batidora y procesador",
    "fixed": "Función, volumen y accesorios mínimos",
    "economy": "Velocidades básicas y accesorio de trabajo fijo o sencillo.",
    "balanced": "Varias velocidades útiles y accesorios extraíbles y lavables.",
    "premium": "Sistema de transmisión y límites de trabajo documentados, con recipientes y accesorios de repuesto.",
    "page": 9
  },
  {
    "family": "Batería de ollas de acero",
    "fixed": "Material, diámetros y tipo de cocina",
    "economy": "Pared y fondo de acero de una sola capa.",
    "balanced": "Acero con base encapsulada de núcleo conductor.",
    "premium": "Construcción multicapa documentada que se extiende por el fondo y las paredes.",
    "page": 10
  },
  {
    "family": "Sartén antiadherente",
    "fixed": "Diámetro útil y fuente de calor",
    "economy": "Cuerpo de aluminio sencillo con recubrimiento identificado.",
    "balanced": "Aluminio grueso o fundido y sistema de recubrimiento especificado.",
    "premium": "Cuerpo reforzado con resistencia a la abrasión del recubrimiento documentada para el modelo.",
    "page": 10
  },
  {
    "family": "Cuchillos de cocina",
    "fixed": "Función y longitud de hoja",
    "economy": "Hoja estampada con mango fijo y material identificado.",
    "balanced": "Tipo de acero declarado, filo que admite afilado y unión de mango identificada.",
    "premium": "Acero y tratamiento térmico documentados, geometría de filo especificada y mantenimiento posible.",
    "page": 10
  },
  {
    "family": "Tabla de picar",
    "fixed": "Medidas y método de lavado",
    "economy": "Superficie de corte de una pieza delgada.",
    "balanced": "Tabla de espesor declarado y apoyo estable para el uso previsto.",
    "premium": "Superficie renovable o reemplazable, con resistencia al lavado o al alabeo documentada.",
    "page": 10
  },
  {
    "family": "Espátulas y cucharones",
    "fixed": "Piezas, tamaño y calor de uso",
    "economy": "Utensilio de una pieza con material declarado.",
    "balanced": "Mango o núcleo reforzado y temperatura máxima declarada cuando corresponda.",
    "premium": "Pieza reforzada con resistencia a ciclos de calor y lavado documentada o cabezal reemplazable.",
    "page": 10
  },
  {
    "family": "Recipientes de conservación",
    "fixed": "Volumen y uso en frío o calor",
    "economy": "Tapa a presión sencilla.",
    "balanced": "Cierre perimetral con junta y aptitud de uso térmico indicada.",
    "premium": "Junta o tapa de recambio y desempeño de cierre documentado tras uso repetido.",
    "page": 10
  },
  {
    "family": "Moldes y bandejas de horno",
    "fixed": "Medida y temperatura de uso",
    "economy": "Lámina simple con borde doblado.",
    "balanced": "Cuerpo de mayor espesor declarado y bordes reforzados.",
    "premium": "Construcción con resistencia al alabeo documentada y acabado renovable o apto para uso intensivo.",
    "page": 10
  },
  {
    "family": "Colador y tazón",
    "fixed": "Diámetro, capacidad y función",
    "economy": "Pieza moldeada o malla liviana con borde sencillo.",
    "balanced": "Borde y asas reforzados con base estable.",
    "premium": "Construcción de una pieza o uniones reforzadas con material de grado declarado y reposición individual.",
    "page": 10
  },
  {
    "family": "Horno tostador",
    "fixed": "Cavidad y bandeja útil",
    "economy": "Calor superior e inferior con temporizador mecánico.",
    "balanced": "Selector independiente de funciones y convección por ventilador.",
    "premium": "Sonda o control térmico con tolerancia documentada, con bandejas y piezas de recambio.",
    "page": 11
  },
  {
    "family": "Olla de cocción lenta",
    "fixed": "Volumen y tipo de recipiente",
    "economy": "Selector de calor bajo o alto con olla extraíble.",
    "balanced": "Tiempo programable y paso automático a mantenimiento de calor.",
    "premium": "Control de temperatura por sonda o programa ajustable con recipiente y tapa de repuesto.",
    "page": 11
  },
  {
    "family": "Olla a presión",
    "fixed": "Capacidad, energía y uso previsto",
    "economy": "Control de una presión de trabajo declarada.",
    "balanced": "Selección de dos o más presiones y junta reemplazable.",
    "premium": "Ajuste de programas o presión para distintas preparaciones con repuestos identificados para las piezas de desgaste.",
    "page": 11
  },
  {
    "family": "Báscula de cocina",
    "fixed": "Carga máxima y resolución",
    "economy": "Pesaje y tara manual con lectura única.",
    "balanced": "Tara sucesiva y unidades seleccionables con resolución declarada.",
    "premium": "Repetibilidad o tolerancia documentada en el intervalo requerido y posibilidad de comprobar el ajuste.",
    "page": 11
  },
  {
    "family": "Termo y jarra térmica",
    "fixed": "Volumen y temperatura de uso",
    "economy": "Recipiente aislado con tapón fijo o roscado sencillo.",
    "balanced": "Doble pared al vacío y tiempo de retención declarado.",
    "premium": "Retención documentada con temperatura inicial, final y duración, con tapa o junta sustituible.",
    "page": 11
  },
  {
    "family": "Sartén de hierro fundido",
    "fixed": "Diámetro útil y tipo de cocina",
    "economy": "Cuerpo de fundición con superficie que requiere curado por el usuario.",
    "balanced": "Superficie precurada o esmaltada, con acabado y mantenimiento identificados.",
    "premium": "Acabado y uniformidad de la superficie documentados, con proceso de restauración o servicio posventa identificado.",
    "page": 11
  },
  {
    "family": "Vajilla",
    "fixed": "Puestos y piezas por puesto",
    "economy": "Línea básica de loza, vidrio o porcelana con composición identificada.",
    "balanced": "Piezas disponibles por separado y aptitud para lavavajillas y microondas declarada.",
    "premium": "Línea con resistencia a impactos o despostillado documentada y reposición por pieza.",
    "page": 12
  },
  {
    "family": "Cubiertos",
    "fixed": "Piezas por puesto",
    "economy": "Acero identificado y mango de construcción sencilla.",
    "balanced": "Composición y espesor declarados, con acabado uniforme y lavado especificado.",
    "premium": "Composición y espesor declarados, equilibrio o construcción del mango especificados y reposición individual.",
    "page": 12
  },
  {
    "family": "Vasos y jarras",
    "fixed": "Volumen y unidades",
    "economy": "Vidrio o polímero estándar con borde sencillo.",
    "balanced": "Borde reforzado o pieza apilable diseñada para uso frecuente.",
    "premium": "Templado o refuerzo con resistencia a impacto o choque térmico documentada y reposición individual.",
    "page": 12
  },
  {
    "family": "Copas",
    "fixed": "Bebida, capacidad y unidades",
    "economy": "Copa moldeada de forma estándar.",
    "balanced": "Copa con forma específica para la bebida y borde acabado o pulido.",
    "premium": "Geometría y espesor especificados, borde acabado y disponibilidad de reposición en la misma línea.",
    "page": 12
  },
  {
    "family": "Tazas",
    "fixed": "Volumen y número de unidades",
    "economy": "Cerámica o vidrio de línea básica.",
    "balanced": "Asa y esmalte de línea apta para el lavado previsto, con reposición individual.",
    "premium": "Línea de uso intensivo con resistencia del borde o del esmalte a lavados repetidos documentada.",
    "page": 12
  },
  {
    "family": "Manteles y servilletas",
    "fixed": "Medidas y puestos",
    "economy": "Tejido sencillo de poliéster o mezcla con remate básico.",
    "balanced": "Composición declarada y dobladillos reforzados para lavado frecuente.",
    "premium": "Tejido y acabado con encogimiento y resistencia del color al lavado documentados.",
    "page": 12
  },
  {
    "family": "Lavadora",
    "fixed": "Carga útil y tipo de carga",
    "economy": "Ciclos básicos y niveles de agua o tiempo predefinidos.",
    "balanced": "Selección de centrifugado y sensores de carga o ciclo adaptativo.",
    "premium": "Dosificación automática o ajuste de ciclo por sensores, con consumos comparables documentados.",
    "page": 13
  },
  {
    "family": "Secadora de ropa",
    "fixed": "Capacidad, energía y ventilación",
    "economy": "Secado por tiempo y niveles de calor.",
    "balanced": "Sensor de humedad con parada automática.",
    "premium": "Secado por sensor con consumo declarado por ciclo y gestión diferenciada de temperatura para textiles.",
    "page": 13
  },
  {
    "family": "Lavasecadora",
    "fixed": "Capacidad al lavar y al secar",
    "economy": "Funciones combinadas con tiempos o programas fijos.",
    "balanced": "Sensor de carga o humedad y regulación de centrifugado.",
    "premium": "Control independiente de resultados de lavado y secado por sensores, con consumos del ciclo completo declarados.",
    "page": 13
  },
  {
    "family": "Aspiradora",
    "fixed": "Superficie, formato y área",
    "economy": "Aspiración convencional con filtro básico reemplazable.",
    "balanced": "Potencia regulable o cepillo para la superficie, con filtros disponibles.",
    "premium": "Filtración del equipo completo documentada o cabezal con desempeño de recogida medido, y repuestos identificados.",
    "page": 13
  },
  {
    "family": "Plancha de ropa",
    "fixed": "Tipo de prenda y función",
    "economy": "Suela sencilla y termostato regulable.",
    "balanced": "Vapor regulable y sistema antigoteo.",
    "premium": "Caudal continuo declarado, sistema antical mantenible y repuestos o servicio documentados.",
    "page": 13
  },
  {
    "family": "Trapeador y balde",
    "fixed": "Piso y superficie de limpieza",
    "economy": "Mango fijo y cabezal sencillo.",
    "balanced": "Cabezal lavable y reemplazable, con escurridor integrado.",
    "premium": "Sistema con separación de agua limpia y usada o dosificación controlada, con recambios del mecanismo.",
    "page": 13
  },
  {
    "family": "Tendedero y canasta",
    "fixed": "Carga, volumen y espacio de uso",
    "economy": "Estructura plástica o metálica sencilla.",
    "balanced": "Uniones reforzadas, plegado o ventilación según la función.",
    "premium": "Carga admisible y resistencia a humedad documentadas, con uniones o ruedas sustituibles si aplica.",
    "page": 13
  },
  {
    "family": "Lámpara de mesa o piso",
    "fixed": "Flujo requerido y ubicación",
    "economy": "Base fija y encendido sencillo.",
    "balanced": "Dirección de luz ajustable o regulación de intensidad compatible.",
    "premium": "Control ajustable y óptica con distribución o control de deslumbramiento documentados, con fuente sustituible.",
    "page": 14
  },
  {
    "family": "Bombillo y luminaria LED",
    "fixed": "Lúmenes, tono y casquillo",
    "economy": "Flujo, potencia y temperatura de color identificados.",
    "balanced": "Reproducción cromática y vida útil declaradas, con regulación cuando se exige.",
    "premium": "Mantenimiento de flujo y estabilidad cromática documentados, con desempeño verificado en el modo de regulación.",
    "page": 14
  },
  {
    "family": "Ventilador",
    "fixed": "Diámetro, montaje y espacio",
    "economy": "Velocidades fijas y controles básicos.",
    "balanced": "Caudal y nivel de ruido declarados con control de velocidad.",
    "premium": "Control continuo o de amplio rango con caudal, ruido y consumo documentados en modos comparables.",
    "page": 14
  },
  {
    "family": "Aire acondicionado",
    "fixed": "Capacidad térmica y tipo de equipo",
    "economy": "Control convencional de temperatura con eficiencia identificada.",
    "balanced": "Modulación del compresor con eficiencia estacional declarada.",
    "premium": "Modulación y desempeño parcial documentados, con mejor eficiencia y ruido que el patrón medio de igual capacidad y métrica.",
    "page": 14
  },
  {
    "family": "Calentador de agua",
    "fixed": "Tipo, energía y caudal requerido",
    "economy": "Selección manual de potencia o temperatura.",
    "balanced": "Termostato con regulación estable en el intervalo de uso declarado.",
    "premium": "Control modulante y estabilidad de temperatura especificada al variar el caudal o la demanda.",
    "page": 14
  },
  {
    "family": "Cortinas y persianas",
    "fixed": "Medidas, montaje y opacidad",
    "economy": "Tela o lámina sencilla con accionamiento manual.",
    "balanced": "Mecanismo reforzado y tejido con opacidad identificada.",
    "premium": "Opacidad o desempeño térmico medido, con mecanismo mantenible y recambios disponibles.",
    "page": 14
  },
  {
    "family": "Televisor",
    "fixed": "Diagonal, resolución y conexiones",
    "economy": "Panel con frecuencia nativa básica y controles estándar de imagen.",
    "balanced": "Contraste mejorado mediante atenuación local o frecuencia nativa superior al patrón básico de igual tamaño.",
    "premium": "Control por píxel o atenuación por zonas con contraste y brillo HDR medidos para el modelo.",
    "page": 15
  },
  {
    "family": "Barra de sonido",
    "fixed": "Conexiones y espacio de instalación",
    "economy": "Reproducción estéreo integrada con controles básicos.",
    "balanced": "Canal central dedicado o subwoofer independiente con nivel ajustable.",
    "premium": "Canales físicos adicionales o calibración de sala con configuración y respuesta documentadas.",
    "page": 15
  },
  {
    "family": "Router o sistema wifi",
    "fixed": "Área, acceso a internet y puertos",
    "economy": "Router con gestión básica de red y cobertura para la ubicación prevista.",
    "balanced": "Gestión de prioridad de tráfico o expansión en malla compatible.",
    "premium": "Enlace dedicado entre nodos o gestión avanzada por segmento, con capacidad bajo carga documentada.",
    "page": 15
  },
  {
    "family": "Monitor",
    "fixed": "Diagonal, resolución y uso",
    "economy": "Panel con ajustes básicos y soporte fijo.",
    "balanced": "Soporte regulable y cobertura de color o respuesta de movimiento declarada para el uso previsto.",
    "premium": "Calibración individual para trabajo de color o rendimiento de movimiento medido para uso interactivo.",
    "page": 15
  },
  {
    "family": "Parlante portátil",
    "fixed": "Tamaño y autonomía mínima",
    "economy": "Un solo módulo con conexión inalámbrica y control de volumen.",
    "balanced": "Ecualización ajustable y autonomía declarada bajo condiciones identificadas.",
    "premium": "Respuesta y distorsión medidas para niveles de escucha definidos, con batería o servicio de reemplazo.",
    "page": 15
  },
  {
    "family": "Mueble de terraza",
    "fixed": "Plazas, área y exposición",
    "economy": "Pieza moldeada o estructura con acabado exterior identificado.",
    "balanced": "Material con tratamiento para intemperie y cojines o fundas extraíbles cuando corresponda.",
    "premium": "Resistencia a radiación UV o corrosión documentada para la exposición prevista, con piezas reemplazables.",
    "page": 16
  },
  {
    "family": "Sombrilla y toldo móvil",
    "fixed": "Área de sombra y anclaje",
    "economy": "Lona y bastidor con apertura manual sencilla.",
    "balanced": "Lona con protección UV declarada y estructura con uniones reforzadas.",
    "premium": "Bastidor con condiciones de viento de uso declaradas, con lona y varillas sustituibles.",
    "page": 16
  },
  {
    "family": "Parrilla",
    "fixed": "Combustible, superficie y ubicación",
    "economy": "Rejilla y control de calor de una zona.",
    "balanced": "Dos zonas de cocción regulables y componentes de limpieza extraíbles.",
    "premium": "Control independiente de zonas con componentes de grado declarado y parrillas o quemadores reemplazables.",
    "page": 16
  },
  {
    "family": "Manguera y riego",
    "fixed": "Longitud, presión y conexión",
    "economy": "Manguera de una capa o tubo flexible de uso doméstico.",
    "balanced": "Manguera reforzada con presión de trabajo y conectores identificados.",
    "premium": "Refuerzo con presión y resistencia UV documentadas y conexiones reparables.",
    "page": 16
  },
  {
    "family": "Macetero y jardinera",
    "fixed": "Tamaño, drenaje y ubicación",
    "economy": "Contenedor sencillo con drenaje básico.",
    "balanced": "Depósito o bandeja integrada y material apto para la exposición prevista.",
    "premium": "Sistema de riego regulable o componentes modulares con resistencia UV documentada.",
    "page": 16
  },
  {
    "family": "Alfombra de entrada",
    "fixed": "Medidas y tipo de exposición",
    "economy": "Superficie sencilla para retener suciedad.",
    "balanced": "Base adherente y fibras o relieve que pueden limpiarse según ficha.",
    "premium": "Clase de tránsito o desempeño de retención documentado, con base y superficie mantenibles.",
    "page": 16
  }
];

export const generalRule: HouseholdRule = {
  family: 'Definiciones generales', page: 1,
  fixed: 'Comparar variantes exactas que cumplan los requisitos del proyecto. Asignar la gama más alta cuyas condiciones estén acreditadas.',
  economy: 'Configuración esencial con construcción y funciones básicas identificadas en la ficha del modelo.',
  balanced: 'Un rasgo verificable mejora el desempeño, la limpieza, la durabilidad o el control en el uso frecuente.',
  premium: 'La ficha acredita la construcción, el desempeño o la posibilidad de mantenimiento exigidos para la familia.',
};

export const originalGuide: HouseholdGuide = { version: GUIDE_VERSION, revision: 0, general: generalRule, rules: householdRules };
