package rest.service.impl;

import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Operation prise dans un interblocage de MariaDB : journaux d'appaul des 15, 21 et 22/12, suppression d'une suggestion
 * rendue en erreur 500. MariaDB annule alors toute la transaction et demande de la refaire : elle est rejouee au plus
 * deux fois, dans une transaction neuve (chaque appel au service en ouvre une). Toute autre erreur, ou un interblocage
 * qui se repete, remonte telle quelle.
 */
public final class RepriseInterblocage {

    private static final Logger LOG = Logger.getLogger(RepriseInterblocage.class.getName());
    static final int ESSAIS = 3;
    private static final long PAUSE_MS = 100L;

    private RepriseInterblocage() {
    }

    public static void executer(String operation, Runnable appel) {
        for (int essai = 1;; essai++) {
            try {
                appel.run();
                return;
            } catch (RuntimeException e) {
                if (essai >= ESSAIS || !BattementSaisie.interblocage(e)) {
                    throw e;
                }
                LOG.log(Level.INFO, "{0} : interblocage de la base, essai {1} refait",
                        new Object[] { operation, essai });
                try {
                    Thread.sleep(PAUSE_MS * essai);
                } catch (InterruptedException i) {
                    Thread.currentThread().interrupt();
                    throw e;
                }
            }
        }
    }
}
