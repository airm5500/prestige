package util;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * J28-7 : remplace {@code toolkits.utils.date.getDate(jour, heure)}, qui imprimait trois lignes sur la sortie standard
 * à chaque appel (1 128 lignes dans le journal de la capitale du 24 au 27/11), sans rien changer à la date rendue.
 * <p>
 * Même règle que l'ancienne méthode : {@code jour} au format {@code aaaa/MM/jj}, {@code heure} au format {@code HH:mm}
 * ; lecture tolérante (un mois 13 passe à l'année suivante) ; entrée illisible, incomplète ou nulle : la date du
 * moment. Un formateur par appel : celui de la boîte à outils était partagé entre les fils, ce qui n'est pas sûr.
 */
public final class JourHeure {

    private static final Logger LOG = Logger.getLogger(JourHeure.class.getName());

    private JourHeure() {
    }

    public static Date date(String jour, String heure) {
        try {
            String[] p = jour.split("/");
            String texte = p[0] + "-" + p[1] + "-" + p[2] + " " + heure + ":00";
            try {
                return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss").parse(texte);
            } catch (Exception illisible) {
                return new Date();
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "jour illisible, date du moment retenue", e);
            return new Date();
        }
    }
}
