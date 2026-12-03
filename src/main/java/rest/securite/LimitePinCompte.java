package rest.securite;

import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Retour du 03/12 (relecture) : le code PIN est unique, donc « Mon compte » refuse un code deja pris. Sans limite
 * propre, ce refus permettait d'essayer les 10 000 codes et de trouver ceux des collegues (un enregistrement reussi
 * remettait la limite de connexion a zero). Par compte et par jour : au plus {@value #MAX_PRIS} refus « deja pris » et
 * au plus {@value #MAX_CHANGEMENTS} changements de code ; un enregistrement reussi ne remet rien a zero. Au-dela, tout
 * changement est refuse jusqu'au lendemain, avec un message qui ne dit rien des codes.
 */
public final class LimitePinCompte {

    public static final int MAX_PRIS = 3;
    public static final int MAX_CHANGEMENTS = 3;
    public static final String MESSAGE = "Trop d'essais de code PIN aujourd'hui : réessayez demain.";

    private static final LimitePinCompte INSTANCE = new LimitePinCompte(LocalDate::now);

    private final Map<String, int[]> compteurs = new ConcurrentHashMap<>();
    private final Supplier<LocalDate> jour;

    LimitePinCompte(Supplier<LocalDate> jour) {
        this.jour = jour;
    }

    public static LimitePinCompte instance() {
        return INSTANCE;
    }

    private int[] du(String userId) {
        String aujourdhui = jour.get().toString();
        compteurs.keySet().removeIf(k -> !k.startsWith(aujourdhui + "|"));
        return compteurs.computeIfAbsent(aujourdhui + "|" + userId, k -> new int[2]);
    }

    /** Message de refus si le compte a epuise ses essais du jour, sinon null. */
    public synchronized String refus(String userId) {
        int[] c = du(userId);
        return c[0] >= MAX_PRIS || c[1] >= MAX_CHANGEMENTS ? MESSAGE : null;
    }

    /** Un code refuse parce qu'il est deja pris. */
    public synchronized void pris(String userId) {
        du(userId)[0]++;
    }

    /** Un code enregistre. */
    public synchronized void change(String userId) {
        du(userId)[1]++;
    }
}
