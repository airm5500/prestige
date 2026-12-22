package rest.service.fne;

/** Compte FNE utilise : reel (PRODUCTION) ou d'essai (TEST). */
public enum ModeFne {
    PRODUCTION("Production"), TEST("Test");

    private final String libelle;

    ModeFne(String libelle) {
        this.libelle = libelle;
    }

    public String getLibelle() {
        return libelle;
    }

    /** Mode ecrit exactement PRODUCTION ou TEST ; null sinon (jamais de valeur devinee). */
    public static ModeFne lire(String texte) {
        for (ModeFne m : values()) {
            if (m.name().equals(texte)) {
                return m;
            }
        }
        return null;
    }
}
