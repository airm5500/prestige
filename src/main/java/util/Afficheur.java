/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package util;

import com.fazecast.jSerialComm.SerialPort;

import java.io.IOException;
import java.io.OutputStream;
import java.util.function.LongSupplier;
import java.util.logging.Level;
import java.util.logging.Logger;
import toolkits.utils.jdom;

/**
 *
 * @author kkoffi
 */
public class Afficheur {

    private static final Logger LOG = Logger.getLogger(Afficheur.class.getName());
    private static Afficheur INSTANCE = null;
    private static final String PORT_NUM = jdom.com_port_displayer;

    /** Port de l'afficheur : le port serie reel, ou un faux port dans les tests. */
    interface Port {

        boolean isOpen();

        void open();

        void close();

        void write(char c) throws IOException;
    }

    private final String portNum;
    private final Port port;
    private final LongSupplier horloge;

    public static synchronized Afficheur getInstance() {
        if (INSTANCE == null) {
            INSTANCE = new Afficheur();
        }
        return INSTANCE;
    }

    private Afficheur() {
        this.portNum = PORT_NUM;
        this.port = portSerie(PORT_NUM);
        this.horloge = () -> System.nanoTime() / 1_000_000L; // horloge monotone : un changement d'heure ne fausse pas
                                                             // les delais
    }

    /** Tests : un faux port et une horloge en millisecondes. */
    Afficheur(String portNum, Port port, LongSupplier horloge) {
        this.portNum = portNum;
        this.port = port;
        this.horloge = horloge;
    }

    private static Port portSerie(String portNum) {
        if (!org.apache.commons.lang3.StringUtils.isNoneEmpty(portNum)) {
            return null;
        }
        try {
            SerialPort serialPort = SerialPort.getCommPort(portNum);
            OutputStream outStream = serialPort.getOutputStream();
            return new Port() {
                @Override
                public boolean isOpen() {
                    return serialPort.isOpen();
                }

                @Override
                public void open() {
                    serialPort.openPort();
                }

                @Override
                public void close() {
                    serialPort.closePort();
                }

                @Override
                public void write(char c) throws IOException {
                    outStream.write(c);
                }
            };
        } catch (Exception e) {
            LOG.log(Level.SEVERE, e.getLocalizedMessage());
            return null;
        }
    }

    /*
     * Afficheur debranche (Ferke, 18/12) : une ligne GRAVE par caractere, 40 par article, 102 760 dans la journee ; le
     * journal du serveur tournait toutes les 35 a 60 minutes et cachait les vraies erreurs. Desormais : une ligne au
     * debut de la panne, puis au plus un rappel toutes les 10 minutes avec le nombre d'echecs tus, et une ligne quand
     * une ligne complete passe de nouveau. Une ligne a afficher s'arrete au premier caractere en echec. Une ligne est
     * envoyee d'un bloc (verrou) : deux requetes ne melangent pas leurs caracteres, et l'etat de panne suit la derniere
     * ecriture (contre-verification Codex du 18/12).
     */
    static final long RAPPEL_MS = 10 * 60 * 1000L;
    private boolean enPanne;
    private long dernierSignal;
    private long debutPanne;
    private int tus;

    private synchronized void signalerEchec(String cause) {
        long maintenant = horloge.getAsLong();
        if (!enPanne) {
            enPanne = true;
            debutPanne = maintenant;
            dernierSignal = maintenant;
            tus = 0;
            LOG.log(Level.SEVERE,
                    "Afficheur client injoignable (port {0}) : {1} ; rappel au plus toutes les 10 minutes",
                    new Object[] { portNum, cause });
            return;
        }
        if (maintenant - dernierSignal >= RAPPEL_MS) {
            LOG.log(Level.SEVERE,
                    "Afficheur client toujours injoignable (port {0}) depuis {1} min : {2} \u00e9chec(s) tus ({3})",
                    new Object[] { portNum, (maintenant - debutPanne) / 60000, tus, cause });
            dernierSignal = maintenant;
            tus = 0;
        } else {
            tus++;
        }
    }

    private synchronized void signalerSucces() {
        if (enPanne) {
            enPanne = false;
            LOG.log(Level.INFO, "Afficheur client de nouveau joignable (port {0}) apr\u00e8s {1} min",
                    new Object[] { portNum, (horloge.getAsLong() - debutPanne) / 60000 });
        }
    }

    private boolean configure() {
        return org.apache.commons.lang3.StringUtils.isNoneEmpty(portNum) && port != null;
    }

    /** Un caractere a l'afficheur ; faux si l'ecriture a echoue (port debranche). */
    private synchronized boolean ecrire(char envoie) {
        open();
        try {
            port.write(envoie);
            return true;
        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());
            close();
            return false;
        }
    }

    public synchronized void communique(char envoie) {
        if (configure()) {
            ecrire(envoie);
        }
    }

    /**
     * Méthode de fermeture des flux et port.
     */
    public synchronized void close() {
        try {
            port.close();
        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());
        }

    }

    public synchronized void open() {
        try {
            if (!port.isOpen()) {
                port.open();
            }

        } catch (Exception e) {
            signalerEchec(e.getLocalizedMessage());

        }
    }

    public void affichage(String data, String position) {
        if (!configure()) {
            return;
        }
        String ligne;
        try {
            String remain = "";
            for (int i = 0; i < (20 - data.length()); i++) {
                remain += " ";
            }
            ligne = position.equals("begin") ? remain + data : data + remain;
        } catch (Exception e) {
            // donnee a afficher invalide : ce n'est pas une panne de l'afficheur
            LOG.log(Level.SEVERE, "Afficheur client : ligne a afficher invalide ({0})", e.toString());
            return;
        }
        envoyer(ligne);
    }

    public void affichage(String data) {
        affichage(data, "");
    }

    /** La ligne d'un bloc, jusqu'au premier echec ; une ligne complete signale le retour de l'afficheur. */
    private synchronized void envoyer(String ligne) {
        open();
        for (String tab1 : ligne.split("")) {
            if (!ecrire(tab1.charAt(0))) {
                return;
            }
        }
        signalerSucces();
    }
}
