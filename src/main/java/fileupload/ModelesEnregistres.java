package fileupload;

import java.util.List;
import javax.persistence.EntityManager;

/** Configuration des fichiers grossiste : modele enregistre, retrouve par la valeur choisie a l'import. */
public final class ModelesEnregistres {

    public static final String ABSENT = "Ce modèle de fichier n'existe plus pour ce grossiste : choisissez-en un autre.";

    private ModelesEnregistres() {
    }

    public static boolean estPerso(String modele) {
        return modele != null && modele.startsWith(ModeleFichier.PREFIXE);
    }

    /** Modele actif de ce grossiste ; {@link IllegalArgumentException}, message affichable, sinon. */
    public static ModeleFichier charger(EntityManager em, String modele, String grossisteId) {
        return ModeleFichier.de(reglage(em, modele, grossisteId));
    }

    /** Empreinte d'un reglage : change des qu'il est modifie (autre poste, entre l'analyse et la creation). */
    public static String version(String reglage) {
        return java.util.UUID.nameUUIDFromBytes(reglage.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
    }

    /** Empreinte du modele entier, nom compris ; vide s'il n'existe plus. */
    public static String versionComplete(EntityManager em, String id) {
        List<?> l = em
                .createNativeQuery(
                        "SELECT nom, reglage FROM modele_fichier_grossiste WHERE id = ?1 AND statut = 'enable'")
                .setParameter(1, id).getResultList();
        return l.isEmpty() ? "" : versionComplete(((Object[]) l.get(0))[0], ((Object[]) l.get(0))[1]);
    }

    public static String versionComplete(Object nom, Object reglage) {
        return version(nom + "\n" + reglage);
    }

    public static String reglage(EntityManager em, String modele, String grossisteId) {
        List<?> l = em
                .createNativeQuery("SELECT reglage FROM modele_fichier_grossiste WHERE id = ?1"
                        + " AND lg_GROSSISTE_ID = ?2 AND sens = 'IMPORT' AND statut = 'enable'")
                .setParameter(1, estPerso(modele) ? modele.substring(ModeleFichier.PREFIXE.length()) : "")
                .setParameter(2, grossisteId == null ? "" : grossisteId).getResultList();
        if (l.isEmpty()) {
            throw new IllegalArgumentException(ABSENT);
        }
        return String.valueOf(l.get(0));
    }
}
