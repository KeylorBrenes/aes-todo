const NAME_MAX: usize = 30;

/// Nombre válido de una etiqueta: sin blancos en los extremos, no vacío y de 30 puntos de
/// código como máximo.
#[derive(Debug, PartialEq, Eq)]
pub struct LabelName(String);

impl LabelName {
    /// Quita los blancos Unicode de los extremos y valida. El largo cuenta puntos de código.
    pub fn parse(raw: &str) -> Result<Self, LabelNameError> {
        let name = raw.trim();

        if name.is_empty() {
            return Err(LabelNameError::Required);
        }
        if name.chars().count() > NAME_MAX {
            return Err(LabelNameError::TooLong);
        }

        Ok(Self(name.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// El nombre en minúsculas (reglas Unicode): la forma con que se comparan dos nombres.
    pub fn key(&self) -> String {
        self.0.to_lowercase()
    }
}

/// Por qué un texto no sirve como nombre de etiqueta.
#[derive(Debug, PartialEq, Eq)]
pub enum LabelNameError {
    Required,
    TooLong,
}

/// Los colores de la paleta de etiquetas.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LabelColor {
    Tomato,
    Amber,
    Olive,
    Teal,
    Blue,
    Violet,
    Pink,
    Slate,
}

impl LabelColor {
    /// Acepta solo las claves exactas de la paleta.
    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "tomato" => Some(Self::Tomato),
            "amber" => Some(Self::Amber),
            "olive" => Some(Self::Olive),
            "teal" => Some(Self::Teal),
            "blue" => Some(Self::Blue),
            "violet" => Some(Self::Violet),
            "pink" => Some(Self::Pink),
            "slate" => Some(Self::Slate),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Tomato => "tomato",
            Self::Amber => "amber",
            Self::Olive => "olive",
            Self::Teal => "teal",
            Self::Blue => "blue",
            Self::Violet => "violet",
            Self::Pink => "pink",
            Self::Slate => "slate",
        }
    }
}

/// Una etiqueta guardada.
#[derive(Debug, PartialEq, Eq)]
pub struct Label {
    pub id: i64,
    pub name: String,
    /// La clave del color, tal como está en la base.
    pub color: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn name(raw: &str) -> LabelName {
        LabelName::parse(raw).unwrap()
    }

    #[test]
    fn el_nombre_vacio_o_solo_de_blancos_es_obligatorio() {
        for raw in ["", "   ", "\u{3000}", "\t\n", "\u{a0}\u{2003}"] {
            assert_eq!(
                LabelName::parse(raw),
                Err(LabelNameError::Required),
                "{raw:?}"
            );
        }
    }

    #[test]
    fn acepta_30_puntos_de_codigo_y_rechaza_31() {
        for unit in ["a", "😀", "é"] {
            assert!(LabelName::parse(&unit.repeat(30)).is_ok(), "{unit}");
            assert_eq!(
                LabelName::parse(&unit.repeat(31)),
                Err(LabelNameError::TooLong),
                "{unit}"
            );
        }
    }

    #[test]
    fn quita_los_blancos_de_los_extremos_y_no_los_cuenta() {
        let raw = format!("  {}\u{3000}", "a".repeat(30));

        assert_eq!(name(&raw).as_str(), "a".repeat(30));
        assert_eq!(name("  Casa  ").as_str(), "Casa");
        assert_eq!(name("Casa  azul").as_str(), "Casa  azul");
    }

    #[test]
    fn la_clave_ignora_mayusculas_y_distingue_acentos() {
        assert_eq!(name("Casa").key(), name("CASA").key());
        assert_eq!(name("Casa").key(), name("casa").key());
        assert_eq!(name("ÉXITO").key(), name("éxito").key());
        assert_ne!(name("Café").key(), name("Cafe").key());
    }

    #[test]
    fn la_clave_de_un_nombre_valido_es_estable_al_volver_a_leerla() {
        for raw in ["Casa", " ÉXITO ", "Ñandú", "İstanbul", "ΑΣ", "😀"] {
            let once = name(raw);
            let again = name(&once.key());

            assert_eq!(again.key(), once.key(), "{raw:?}");
        }
    }

    #[test]
    fn las_ocho_claves_se_leen_y_se_devuelven_iguales() {
        let keys = [
            "tomato", "amber", "olive", "teal", "blue", "violet", "pink", "slate",
        ];

        for key in keys {
            assert_eq!(LabelColor::parse(key).map(LabelColor::as_str), Some(key));
        }
    }

    #[test]
    fn cualquier_otra_cadena_no_es_un_color() {
        for raw in [
            "Tomato", " tomato", "tomato ", "TOMATO", "red", "", "tomate",
        ] {
            assert_eq!(LabelColor::parse(raw), None, "{raw:?}");
        }
    }
}
