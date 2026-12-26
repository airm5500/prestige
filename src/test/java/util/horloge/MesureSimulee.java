package util.horloge;

/**
 * Tests seulement : mesure d'Internet simulée, par le vrai chemin ({@link ReferenceTemps#mesurer()}, tâche de fond et
 * dernière mesure gardée), sans réseau. L'écart est calculé par {@link ReferenceTemps} lui-même à partir de l'heure
 * d'émission du serveur de temps : le test ne choisit jamais le signe.
 */
public final class MesureSimulee {

    private MesureSimulee() {
    }

    /**
     * Internet a {@code avanceInternetMs} d'avance sur l'horloge du serveur (positif : serveur en retard).
     *
     * @return la mesure rendue par {@link ReferenceTemps#mesurer()}
     */
    public static ReferenceTemps.Mesure internetEnAvanceDe(long avanceInternetMs) {
        ReferenceTemps.mesureur = () -> {
            long t = System.currentTimeMillis();
            return new ReferenceTemps.Mesure(ReferenceTemps.ecart(t, t, t + avanceInternetMs), "ntp:essai", t);
        };
        ReferenceTemps.oublier();
        long fin = System.nanoTime() + 10_000_000_000L;
        ReferenceTemps.Mesure m;
        while ((m = ReferenceTemps.mesurer()) == null) {
            if (System.nanoTime() > fin) {
                throw new IllegalStateException("mesure simulée non rendue");
            }
            Thread.yield();
        }
        return m;
    }

    /** Rend la vraie mesure (réseau) aux tests suivants. */
    public static void retirer() {
        ReferenceTemps.mesureur = ReferenceTemps::mesurerMaintenant;
        ReferenceTemps.oublier();
    }
}
