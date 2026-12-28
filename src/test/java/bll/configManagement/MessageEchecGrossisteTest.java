package bll.configManagement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.SQLException;
import org.junit.jupiter.api.Test;

/** Retour du 28/12 : l'echec d'enregistrement d'un grossiste nomme le champ en cause. */
class MessageEchecGrossisteTest {

    private static String msg(String sql) {
        return MessageEchecGrossiste.de("Impossible de créer le grossiste",
                new RuntimeException("Internal Exception", new RuntimeException(new SQLException(sql))));
    }

    @Test
    void nommeLeChamp() {
        assertEquals(
                "Impossible de créer le grossiste : la saisie du champ « Nom » est trop longue."
                        + " Raccourcissez-la puis enregistrez.",
                msg("Data too long for column 'str_LIBELLE' at row 1"));
        assertEquals("Impossible de créer le grossiste : le champ « Ville » est obligatoire et il est vide.",
                msg("Column 'lg_VILLE_ID' cannot be null"));
        assertTrue(msg("Column 'bool_USE_PHARMA' cannot be null").contains("« bool_USE_PHARMA » de la base"));
        assertTrue(msg("Field 'str_CODE' doesn't have a default value").contains("« Code »"));
        assertTrue(msg("Out of range value for column 'int_COEF_SECURITY' at row 1").contains("sécurité"));
    }

    @Test
    void autreErreurExpliqueeSansDetailTechnique() {
        String m = msg("Communications link failure 10.0.0.1");
        assertTrue(m.startsWith("Impossible de créer le grossiste. ") && m.length() > 45, m);
        assertFalse(m.contains("10.0.0.1"));
        assertFalse(MessageEchecGrossiste.de("Echec", null).isEmpty());
        assertFalse(MessageEchecGrossiste.de("Echec", new RuntimeException()).contains("null"));
    }
}
